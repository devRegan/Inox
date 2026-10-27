import os
from pathlib import Path
from dotenv import load_dotenv

# Base Directory
BASE_DIR = Path(__file__).resolve().parent
ROOT_DIR = BASE_DIR.parent

# Load environment from root .env or local .env
load_dotenv(ROOT_DIR / ".env")
load_dotenv(BASE_DIR / ".env")

SUPABASE_URL = os.getenv("SUPABASE_URL", "https://laiggaadvvyryzutyton.supabase.co").rstrip("/")
SUPABASE_PUBLISHABLE_KEY = os.getenv("SUPABASE_PUBLISHABLE_KEY", "")
SUPABASE_SECRET_KEY = os.getenv("SUPABASE_SECRET_KEY", "")
GROQ_API_KEY = os.getenv("GROQ_API_KEY", "")
TAVILY_API_KEY = os.getenv("TAVILY_API_KEY", "")

DEFAULT_USER_EMAIL = os.getenv("IONX_USER_EMAIL", "reganddev@gmail.com")
DEFAULT_USER_NAME = os.getenv("IONX_USER_NAME", "Regan")

DEFAULT_MODEL = "openai/gpt-oss-120b"
AVAILABLE_MODELS = [
    {
        "id": "openai/gpt-oss-120b",
        "name": "GPT-OSS 120B (Groq)",
        "description": "Flagship 120B high-capacity reasoning model for deep coding, architecture & analysis",
        "badge": "Flagship",
        "speed": "Ultra Fast"
    },
    {
        "id": "qwen/qwen3.8-27b",
        "name": "Qwen 3.8 27B (Groq)",
        "description": "High-efficiency multilingual & code reasoning model with low latency",
        "badge": "Fast",
        "speed": "Lightning"
    },
    {
        "id": "openai/gpt-oss-20b",
        "name": "GPT-OSS 20B (Groq)",
        "description": "Compact, fast conversational reasoning model",
        "badge": "Compact",
        "speed": "Instant"
    }
]
