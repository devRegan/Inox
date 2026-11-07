-- =====================================================================
-- Ionx AI Platform - Database Schema for Supabase (PostgreSQL)
-- Project: Ionx (NexusAI Chat Workspace)
-- Authentication: Supabase Auth (email/password)
-- Features: Multi-session chat history, real-time streaming message log,
--           Tavily web search source citations, cross-chat persistent memory & RAG
-- =====================================================================

-- 1. Enable required extensions
CREATE EXTENSION IF NOT EXISTS "pg_trgm";

-- 2. Profiles / Users Table
CREATE TABLE IF NOT EXISTS public.profiles (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    auth_user_id UUID REFERENCES auth.users(id) ON DELETE CASCADE,
    email TEXT UNIQUE NOT NULL,
    full_name TEXT,
    avatar_url TEXT DEFAULT '',
    plan_tier TEXT NOT NULL DEFAULT 'free',
    preferences JSONB NOT NULL DEFAULT '{"theme": "dark", "preferred_model": "openai/gpt-oss-120b", "web_search_enabled": false, "memory_enabled": true}'::jsonb,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

ALTER TABLE public.profiles
    ADD COLUMN IF NOT EXISTS auth_user_id UUID REFERENCES auth.users(id) ON DELETE CASCADE;
CREATE UNIQUE INDEX IF NOT EXISTS idx_profiles_auth_user_id
    ON public.profiles(auth_user_id)
    WHERE auth_user_id IS NOT NULL;

CREATE OR REPLACE FUNCTION public.handle_new_auth_user()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
    profile_name TEXT := COALESCE(
        NULLIF(NEW.raw_user_meta_data ->> 'full_name', ''),
        split_part(NEW.email, '@', 1)
    );
BEGIN
    IF NEW.email IS NULL THEN
        RETURN NEW;
    END IF;

    INSERT INTO public.profiles (auth_user_id, email, full_name)
    VALUES (NEW.id, NEW.email, profile_name)
    ON CONFLICT (email) DO UPDATE
    SET auth_user_id = EXCLUDED.auth_user_id,
        full_name = CASE
            WHEN public.profiles.full_name IS NULL
              OR public.profiles.full_name = ''
            THEN EXCLUDED.full_name
            ELSE public.profiles.full_name
        END;

    RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.handle_new_auth_user() FROM PUBLIC, anon, authenticated;
DROP TRIGGER IF EXISTS on_auth_user_created ON auth.users;
CREATE TRIGGER on_auth_user_created
    AFTER INSERT ON auth.users
    FOR EACH ROW
    EXECUTE FUNCTION public.handle_new_auth_user();

-- Create profiles for accounts that existed before this schema was applied.
INSERT INTO public.profiles (auth_user_id, email, full_name)
SELECT
    u.id,
    u.email,
    COALESCE(
        NULLIF(u.raw_user_meta_data ->> 'full_name', ''),
        split_part(u.email, '@', 1)
    )
FROM auth.users AS u
WHERE u.email IS NOT NULL
ON CONFLICT (email) DO UPDATE
SET auth_user_id = EXCLUDED.auth_user_id,
    full_name = CASE
        WHEN public.profiles.full_name IS NULL
          OR public.profiles.full_name = ''
        THEN EXCLUDED.full_name
        ELSE public.profiles.full_name
    END;

-- 3. Chats (Conversations) Table
CREATE TABLE IF NOT EXISTS public.chats (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_email TEXT NOT NULL,
    title TEXT NOT NULL DEFAULT 'New Conversation',
    model TEXT NOT NULL DEFAULT 'openai/gpt-oss-120b',
    is_pinned BOOLEAN NOT NULL DEFAULT FALSE,
    system_prompt TEXT DEFAULT '',
    metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
ALTER TABLE public.chats DROP COLUMN IF EXISTS is_archived;

-- Ownership must always be supplied by the authenticated application request.
-- Drop legacy defaults as well as avoiding them on newly created tables.
ALTER TABLE public.profiles ALTER COLUMN full_name DROP DEFAULT;
ALTER TABLE public.chats ALTER COLUMN user_email DROP DEFAULT;

-- 4. Messages Table
CREATE TABLE IF NOT EXISTS public.messages (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    chat_id UUID NOT NULL REFERENCES public.chats(id) ON DELETE CASCADE,
    role TEXT NOT NULL CHECK (role IN ('user', 'assistant', 'system', 'tool')),
    content TEXT NOT NULL,
    sources JSONB NOT NULL DEFAULT '[]'::jsonb,      -- Tavily live web citations: [{title, url, snippet}]
    metadata JSONB NOT NULL DEFAULT '{}'::jsonb,     -- Tokens, latency, model used, reasoning steps
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- 5. Memories (Cross-Chat Long-Term Knowledge) Table
-- Enables the AI to retain facts, instructions, user preferences, and project context across all chats
CREATE TABLE IF NOT EXISTS public.memories (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_email TEXT NOT NULL,
    chat_id UUID REFERENCES public.chats(id) ON DELETE SET NULL,
    category TEXT NOT NULL DEFAULT 'user_fact', -- 'user_fact', 'project_context', 'preference', 'decision'
    memory_text TEXT NOT NULL,
    importance_weight FLOAT NOT NULL DEFAULT 1.0,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
ALTER TABLE public.memories ALTER COLUMN user_email DROP DEFAULT;

-- Remove a user's profile, chats, messages (via cascade), and memories when
-- their Supabase Auth account is deleted by the account-deletion endpoint.
CREATE OR REPLACE FUNCTION public.delete_auth_user_data()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
    profile_email TEXT;
BEGIN
    SELECT email
    INTO profile_email
    FROM public.profiles
    WHERE auth_user_id = OLD.id
    LIMIT 1;

    DELETE FROM public.memories
    WHERE user_email = OLD.email OR user_email = profile_email;
    DELETE FROM public.chats
    WHERE user_email = OLD.email OR user_email = profile_email;
    DELETE FROM public.profiles
    WHERE auth_user_id = OLD.id
       OR email = OLD.email
       OR email = profile_email;

    RETURN OLD;
END;
$$;

REVOKE ALL ON FUNCTION public.delete_auth_user_data() FROM PUBLIC, anon, authenticated;
DROP TRIGGER IF EXISTS on_auth_user_deleted_cleanup ON auth.users;
CREATE TRIGGER on_auth_user_deleted_cleanup
    BEFORE DELETE ON auth.users
    FOR EACH ROW
    EXECUTE FUNCTION public.delete_auth_user_data();

-- Normalize nullable JSON columns from earlier schema versions before enforcing defaults.
DO $$
BEGIN
    IF EXISTS (
        SELECT 1 FROM pg_attribute
        WHERE attrelid = 'public.profiles'::regclass
          AND attname = 'preferences'
          AND NOT attnotnull
          AND NOT attisdropped
    ) THEN
        UPDATE public.profiles SET preferences = '{}'::jsonb WHERE preferences IS NULL;
    END IF;
    IF EXISTS (
        SELECT 1 FROM pg_attribute
        WHERE attrelid = 'public.chats'::regclass
          AND attname = 'metadata'
          AND NOT attnotnull
          AND NOT attisdropped
    ) THEN
        UPDATE public.chats SET metadata = '{}'::jsonb WHERE metadata IS NULL;
    END IF;
    IF EXISTS (
        SELECT 1 FROM pg_attribute
        WHERE attrelid = 'public.messages'::regclass
          AND attname = 'sources'
          AND NOT attnotnull
          AND NOT attisdropped
    ) THEN
        UPDATE public.messages SET sources = '[]'::jsonb WHERE sources IS NULL;
    END IF;
    IF EXISTS (
        SELECT 1 FROM pg_attribute
        WHERE attrelid = 'public.messages'::regclass
          AND attname = 'metadata'
          AND NOT attnotnull
          AND NOT attisdropped
    ) THEN
        UPDATE public.messages SET metadata = '{}'::jsonb WHERE metadata IS NULL;
    END IF;
END $$;

ALTER TABLE public.profiles
    ALTER COLUMN preferences SET DEFAULT '{"theme": "dark", "preferred_model": "openai/gpt-oss-120b", "web_search_enabled": false, "memory_enabled": true}'::jsonb,
    ALTER COLUMN preferences SET NOT NULL;
ALTER TABLE public.chats
    ALTER COLUMN metadata SET DEFAULT '{}'::jsonb,
    ALTER COLUMN metadata SET NOT NULL;
ALTER TABLE public.messages
    ALTER COLUMN sources SET DEFAULT '[]'::jsonb,
    ALTER COLUMN sources SET NOT NULL,
    ALTER COLUMN metadata SET DEFAULT '{}'::jsonb,
    ALTER COLUMN metadata SET NOT NULL;

-- 6. Indexes for account-scoped lists, message history, and search
CREATE INDEX IF NOT EXISTS idx_chats_user_pinned_updated
    ON public.chats(user_email, is_pinned DESC, updated_at DESC);
CREATE INDEX IF NOT EXISTS idx_messages_chat_created
    ON public.messages(chat_id, created_at DESC, id DESC);
CREATE INDEX IF NOT EXISTS idx_memories_user_created
    ON public.memories(user_email, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_messages_fts
    ON public.messages USING gin(to_tsvector('english', content));
CREATE INDEX IF NOT EXISTS idx_memories_fts
    ON public.memories USING gin(to_tsvector('english', memory_text));
CREATE INDEX IF NOT EXISTS idx_chats_title_trgm
    ON public.chats USING gin(title gin_trgm_ops);
CREATE INDEX IF NOT EXISTS idx_messages_content_trgm
    ON public.messages USING gin(content gin_trgm_ops);
CREATE INDEX IF NOT EXISTS idx_memories_text_trgm
    ON public.memories USING gin(memory_text gin_trgm_ops);

-- Remove superseded single-column indexes created by earlier schema versions.
DROP INDEX IF EXISTS public.idx_chats_user_email;
DROP INDEX IF EXISTS public.idx_chats_updated_at;
DROP INDEX IF EXISTS public.idx_chats_pinned;
DROP INDEX IF EXISTS public.idx_messages_chat_id;
DROP INDEX IF EXISTS public.idx_messages_created_at;
DROP INDEX IF EXISTS public.idx_memories_user_email;
DROP INDEX IF EXISTS public.idx_memories_created_at;

-- 7. Trigger to update updated_at timestamps automatically
CREATE OR REPLACE FUNCTION public.handle_updated_at()
RETURNS TRIGGER AS $$
BEGIN
    NEW.updated_at = now();
    RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trigger_update_chats_timestamp ON public.chats;
CREATE TRIGGER trigger_update_chats_timestamp
    BEFORE UPDATE ON public.chats
    FOR EACH ROW
    EXECUTE FUNCTION public.handle_updated_at();

DROP TRIGGER IF EXISTS trigger_update_profiles_timestamp ON public.profiles;
CREATE TRIGGER trigger_update_profiles_timestamp
    BEFORE UPDATE ON public.profiles
    FOR EACH ROW
    EXECUTE FUNCTION public.handle_updated_at();

DROP TRIGGER IF EXISTS trigger_update_memories_timestamp ON public.memories;
CREATE TRIGGER trigger_update_memories_timestamp
    BEFORE UPDATE ON public.memories
    FOR EACH ROW
    EXECUTE FUNCTION public.handle_updated_at();

-- Keep chat ordering current even when messages are written outside the app.
CREATE OR REPLACE FUNCTION public.touch_chat_updated_at()
RETURNS TRIGGER
LANGUAGE plpgsql
SET search_path = ''
AS $$
BEGIN
    IF TG_OP = 'DELETE' THEN
        UPDATE public.chats SET updated_at = now() WHERE id = OLD.chat_id;
    ELSE
        UPDATE public.chats SET updated_at = now() WHERE id = NEW.chat_id;
        IF TG_OP = 'UPDATE' AND OLD.chat_id IS DISTINCT FROM NEW.chat_id THEN
            UPDATE public.chats SET updated_at = now() WHERE id = OLD.chat_id;
        END IF;
    END IF;
    RETURN NULL;
END;
$$;

DROP TRIGGER IF EXISTS trigger_touch_chat_after_message_change ON public.messages;
CREATE TRIGGER trigger_touch_chat_after_message_change
    AFTER INSERT OR UPDATE OR DELETE ON public.messages
    FOR EACH ROW
    EXECUTE FUNCTION public.touch_chat_updated_at();

-- 8. Stored Procedure for Cross-Chat Memory Retrieval (FTS + Ranking)
DROP FUNCTION IF EXISTS public.match_memories(TEXT, TEXT, INT);
CREATE OR REPLACE FUNCTION public.match_memories(
    query_text TEXT,
    p_user_email TEXT,
    match_limit INT DEFAULT 6
)
RETURNS TABLE (
    id UUID,
    memory_text TEXT,
    category TEXT,
    similarity REAL,
    created_at TIMESTAMPTZ
) LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = ''
AS $$
DECLARE
    search_text TEXT := left(btrim(COALESCE(query_text, '')), 500);
    search_query TSQUERY := websearch_to_tsquery('english', search_text);
    result_limit INT := GREATEST(1, LEAST(COALESCE(match_limit, 6), 50));
BEGIN
    IF search_text = '' THEN
        RETURN;
    END IF;

    RETURN QUERY
    SELECT
        m.id,
        m.memory_text,
        m.category,
        (
            ts_rank_cd(to_tsvector('english', m.memory_text), search_query)
            * m.importance_weight
        )::REAL AS similarity,
        m.created_at
    FROM public.memories m
    WHERE m.user_email = p_user_email
      AND (
          search_query @@ to_tsvector('english', m.memory_text)
          OR m.memory_text ILIKE '%' || search_text || '%'
      )
    ORDER BY
        (
            ts_rank_cd(to_tsvector('english', m.memory_text), search_query)
            * m.importance_weight
        ) DESC,
        m.created_at DESC
    LIMIT result_limit;
END;
$$;

-- 9. Stored Procedure for Global Message Search across all chats
DROP FUNCTION IF EXISTS public.search_user_messages(TEXT, TEXT, INT);
CREATE OR REPLACE FUNCTION public.search_user_messages(
    query_text TEXT,
    p_user_email TEXT,
    match_limit INT DEFAULT 15
)
RETURNS TABLE (
    message_id UUID,
    chat_id UUID,
    chat_title TEXT,
    role TEXT,
    content TEXT,
    created_at TIMESTAMPTZ
) LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = ''
AS $$
DECLARE
    search_text TEXT := left(btrim(COALESCE(query_text, '')), 500);
    search_query TSQUERY := websearch_to_tsquery('english', search_text);
    result_limit INT := GREATEST(1, LEAST(COALESCE(match_limit, 15), 100));
BEGIN
    IF search_text = '' THEN
        RETURN;
    END IF;

    RETURN QUERY
    SELECT
        msg.id AS message_id,
        c.id AS chat_id,
        c.title AS chat_title,
        msg.role,
        msg.content,
        msg.created_at
    FROM public.messages msg
    JOIN public.chats c ON msg.chat_id = c.id
    WHERE c.user_email = p_user_email
      AND (
          search_query @@ to_tsvector('english', msg.content)
          OR msg.content ILIKE '%' || search_text || '%'
      )
    ORDER BY
        ts_rank_cd(to_tsvector('english', msg.content), search_query) DESC,
        msg.created_at DESC,
        msg.id DESC
    LIMIT result_limit;
END;
$$;

-- RPCs are only needed by authenticated clients and the trusted backend.
REVOKE ALL ON FUNCTION public.match_memories(TEXT, TEXT, INT) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.search_user_messages(TEXT, TEXT, INT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.match_memories(TEXT, TEXT, INT) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.search_user_messages(TEXT, TEXT, INT) TO authenticated, service_role;

-- 10. Row Level Security (RLS) Configuration
ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.chats ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.messages ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.memories ENABLE ROW LEVEL SECURITY;

-- Replace only policies managed by this project, preserving unrelated custom policies.
DROP POLICY IF EXISTS "Allow public all access on profiles" ON public.profiles;
DROP POLICY IF EXISTS "Allow public all access on chats" ON public.chats;
DROP POLICY IF EXISTS "Allow public all access on messages" ON public.messages;
DROP POLICY IF EXISTS "Allow public all access on memories" ON public.memories;
DROP POLICY IF EXISTS "Authenticated users manage own profile" ON public.profiles;
DROP POLICY IF EXISTS "Authenticated users manage own chats" ON public.chats;
DROP POLICY IF EXISTS "Authenticated users manage own messages" ON public.messages;
DROP POLICY IF EXISTS "Authenticated users manage own memories" ON public.memories;

-- Browser-facing publishable keys may access only rows for the authenticated account.
-- The backend must use SUPABASE_SECRET_KEY (service_role), which bypasses RLS.
CREATE POLICY "Authenticated users manage own profile" ON public.profiles
    FOR ALL TO authenticated
    USING (auth_user_id = (SELECT auth.uid()))
    WITH CHECK (
        auth_user_id = (SELECT auth.uid())
        AND email = (SELECT auth.jwt() ->> 'email')
    );

CREATE POLICY "Authenticated users manage own chats" ON public.chats
    FOR ALL TO authenticated
    USING (user_email = (SELECT auth.jwt() ->> 'email'))
    WITH CHECK (user_email = (SELECT auth.jwt() ->> 'email'));

CREATE POLICY "Authenticated users manage own messages" ON public.messages
    FOR ALL TO authenticated
    USING (EXISTS (
        SELECT 1 FROM public.chats c
        WHERE c.id = messages.chat_id
          AND c.user_email = (SELECT auth.jwt() ->> 'email')
    ))
    WITH CHECK (EXISTS (
        SELECT 1 FROM public.chats c
        WHERE c.id = messages.chat_id
          AND c.user_email = (SELECT auth.jwt() ->> 'email')
    ));

CREATE POLICY "Authenticated users manage own memories" ON public.memories
    FOR ALL TO authenticated
    USING (user_email = (SELECT auth.jwt() ->> 'email'))
    WITH CHECK (user_email = (SELECT auth.jwt() ->> 'email'));

REVOKE ALL ON TABLE public.profiles, public.chats, public.messages, public.memories
    FROM PUBLIC, anon;
GRANT SELECT, INSERT, UPDATE, DELETE
    ON TABLE public.profiles, public.chats, public.messages, public.memories
    TO authenticated, service_role;

-- Public reads allow profile photos to render in the workspace; writes stay account-scoped.
INSERT INTO storage.buckets (
    id,
    name,
    public,
    file_size_limit,
    allowed_mime_types
)
VALUES (
    'profile-photos',
    'profile-photos',
    TRUE,
    2097152,
    ARRAY['image/png', 'image/jpeg', 'image/webp']
)
ON CONFLICT (id) DO UPDATE
SET public = EXCLUDED.public,
    file_size_limit = EXCLUDED.file_size_limit,
    allowed_mime_types = EXCLUDED.allowed_mime_types;

DROP POLICY IF EXISTS "Users upload own profile photos" ON storage.objects;
DROP POLICY IF EXISTS "Users read own profile photos" ON storage.objects;
DROP POLICY IF EXISTS "Users update own profile photos" ON storage.objects;
DROP POLICY IF EXISTS "Users delete own profile photos" ON storage.objects;

CREATE POLICY "Users read own profile photos" ON storage.objects
    FOR SELECT TO authenticated
    USING (
        bucket_id = 'profile-photos'
        AND (storage.foldername(name))[1] = (SELECT auth.uid())::TEXT
    );
CREATE POLICY "Users upload own profile photos" ON storage.objects
    FOR INSERT TO authenticated
    WITH CHECK (
        bucket_id = 'profile-photos'
        AND (storage.foldername(name))[1] = (SELECT auth.uid())::TEXT
    );
CREATE POLICY "Users update own profile photos" ON storage.objects
    FOR UPDATE TO authenticated
    USING (
        bucket_id = 'profile-photos'
        AND (storage.foldername(name))[1] = (SELECT auth.uid())::TEXT
    )
    WITH CHECK (
        bucket_id = 'profile-photos'
        AND (storage.foldername(name))[1] = (SELECT auth.uid())::TEXT
    );
CREATE POLICY "Users delete own profile photos" ON storage.objects
    FOR DELETE TO authenticated
    USING (
        bucket_id = 'profile-photos'
        AND (storage.foldername(name))[1] = (SELECT auth.uid())::TEXT
    );
