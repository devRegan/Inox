import unittest
from unittest.mock import AsyncMock, MagicMock, patch

from search import (
    execute_tavily_search,
    format_search_context,
    requested_image_count,
    should_trigger_image_search,
    should_trigger_search,
)


class ImageSearchIntentTests(unittest.TestCase):
    def test_explicit_image_request_does_not_override_disabled_web_search(self):
        prompt = "Show me an iamge of the current latest Apple device"

        self.assertTrue(should_trigger_image_search(prompt))
        self.assertFalse(should_trigger_search(prompt, manual_toggle=False))
        self.assertTrue(should_trigger_search(prompt, manual_toggle=True))

    def test_current_information_queries_do_not_search_unless_enabled(self):
        self.assertFalse(
            should_trigger_search("What is the latest version?", manual_toggle=False)
        )
        self.assertTrue(
            should_trigger_search("What is the latest version?", manual_toggle=True)
        )

    def test_look_like_request_triggers_image_search(self):
        self.assertTrue(should_trigger_image_search("What does the newest iPhone look like?"))

    def test_unrelated_prompt_does_not_trigger_image_search(self):
        self.assertFalse(should_trigger_image_search("Help me debug this Python function"))

    def test_image_count_defaults_to_one(self):
        self.assertEqual(requested_image_count("Show me an image of a boat"), 1)

    def test_requested_number_of_images_is_detected(self):
        self.assertEqual(requested_image_count("Show me two images of a gaming PC"), 2)
        self.assertEqual(requested_image_count("Find 3 pictures of a gaming PC"), 3)
        self.assertEqual(requested_image_count("Show me a couple of images of boats"), 2)

    def test_image_count_is_capped(self):
        self.assertEqual(requested_image_count("Show me 20 images of boats"), 8)


class TavilyImageResultsTests(unittest.IsolatedAsyncioTestCase):
    async def test_image_search_requests_and_returns_https_images_only(self):
        response = MagicMock()
        response.status_code = 200
        response.json.return_value = {
            "results": [{"title": "Apple", "url": "https://example.com", "content": "Device"}],
            "images": [
                {"url": "https://images.example.com/device.jpg", "description": "A device"},
                {"url": "http://images.example.com/insecure.jpg", "description": "Insecure"},
            ],
        }
        client = MagicMock()
        client.post = AsyncMock(return_value=response)
        client_context = MagicMock()
        client_context.__aenter__.return_value = client
        client_context.__aexit__.return_value = False

        with (
            patch("search.TAVILY_API_KEY", "test-key"),
            patch("search.httpx.AsyncClient", return_value=client_context),
        ):
            result = await execute_tavily_search("latest Apple device", include_images=True)

        self.assertTrue(client.post.await_args.kwargs["json"]["include_images"])
        self.assertTrue(client.post.await_args.kwargs["json"]["include_image_descriptions"])
        self.assertEqual(len(result["images"]), 1)
        self.assertEqual(result["images"][0]["url"], "https://images.example.com/device.jpg")
        self.assertEqual(result["images"][0]["kind"], "image")

    def test_image_only_results_are_included_in_model_context(self):
        context = format_search_context({
            "query": "Apple device",
            "results": [],
            "images": [{
                "url": "https://images.example.com/device.jpg",
                "snippet": "A device",
            }],
        })

        self.assertIn("Image URL: https://images.example.com/device.jpg", context)
        self.assertIn("display these image results inline", context)


if __name__ == "__main__":
    unittest.main()
