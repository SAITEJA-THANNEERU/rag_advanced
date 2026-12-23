from dotenv import load_dotenv
from langchain_community.vectorstores import FAISS

from src.config import get_embeddings
from src.supabase_client import supabase

load_dotenv()

# 1. Initialize the shared CPU embedding singleton ONCE
#    (previously instantiated separately for FAISS and embed_documents)
embeddings = get_embeddings()

# 2. Load the existing FAISS database using the shared embedding instance
vectorstore = FAISS.load_local(
    "vectorstore",
    embeddings,
    allow_dangerous_deserialization=True
)

# 3. Extract existing document chunks
documents = list(vectorstore.docstore._dict.values())

print(f"Total document chunks found: {len(documents)}")

if not documents:
    raise ValueError("No documents found in FAISS.")

# 4. Prevent accidental duplicate migration
existing = (
    supabase.table("rag_documents")
    .select("id")
    .limit(1)
    .execute()
)

if existing.data:
    raise RuntimeError(
        "Supabase already contains documents. "
        "Migration stopped to prevent duplicates."
    )

# 5. Generate embeddings in batches to reduce peak RAM usage
batch_size = 50
uploaded = 0

for i in range(0, len(documents), batch_size):
    batch_docs = documents[i:i + batch_size]
    texts = [doc.page_content for doc in batch_docs]
    vectors = embeddings.embed_documents(texts)

    records = [
        {
            "content": doc.page_content,
            "metadata": doc.metadata,
            "embedding": vector,
        }
        for doc, vector in zip(batch_docs, vectors)
    ]

    response = (
        supabase.table("rag_documents")
        .insert(records)
        .execute()
    )

    uploaded += len(response.data or [])
    print(f"Uploaded {uploaded}/{len(documents)} chunks.")

print("Migration completed successfully!")
print(f"Total chunks migrated: {uploaded}")
