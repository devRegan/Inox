import unittest

from groq_client import build_system_message, model_generation_settings


class SystemMessageTests(unittest.TestCase):
    def test_system_prompt_uses_current_user_name_without_static_identity(self):
        prompt = build_system_message(user_name="Alex Morgan")

        self.assertIn("'Alex Morgan'", prompt)
        self.assertIn("When greeting the user, include this name", prompt)
        self.assertNotIn("Regan", prompt)
        self.assertNotIn("reganddev@gmail.com", prompt)

    def test_empty_name_uses_neutral_fallback(self):
        prompt = build_system_message(user_name=" ")

        self.assertIn("'there'", prompt)

    def test_selected_model_adds_its_response_guidance(self):
        flagship = build_system_message(model="openai/gpt-oss-120b")
        coding = build_system_message(model="qwen/qwen3.8-27b")
        compact = build_system_message(model="openai/gpt-oss-20b")

        self.assertIn("flagship model for complex", flagship)
        self.assertIn("coding and technical work", coding)
        self.assertIn("lightweight tasks", compact)

    def test_model_generation_budgets_match_model_profiles(self):
        self.assertEqual(model_generation_settings("openai/gpt-oss-120b"), (0.3, 8192))
        self.assertEqual(model_generation_settings("qwen/qwen3.8-27b"), (0.35, 4096))
        self.assertEqual(model_generation_settings("openai/gpt-oss-20b"), (0.35, 4096))


if __name__ == "__main__":
    unittest.main()
