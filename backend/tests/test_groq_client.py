import unittest

from groq_client import build_system_message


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


if __name__ == "__main__":
    unittest.main()
