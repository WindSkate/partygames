import unittest

from tts.text import MAX_LENGTH, cache_key, normalise


class NormaliseTest(unittest.TestCase):
    def test_collapses_spaces_and_starts_with_a_capital(self) -> None:
        self.assertEqual(normalise("  бабушка   украла\nдракона! "), "Бабушка украла дракона!")

    def test_keeps_the_rest_of_the_case(self) -> None:
        self.assertEqual(normalise("Учёные доказали, что кот"), "Учёные доказали, что кот")

    def test_cuts_long_texts_at_a_word(self) -> None:
        text = normalise("слово " * 100)
        self.assertLessEqual(len(text), MAX_LENGTH)
        self.assertTrue(text.endswith("слово"))

    def test_empty_stays_empty(self) -> None:
        self.assertEqual(normalise("   "), "")


class CacheKeyTest(unittest.TestCase):
    def test_depends_on_voice_and_text(self) -> None:
        key = cache_key("ru_RU-ruslan-medium", "Кот")
        self.assertRegex(key, r"^tts/[a-f0-9]{64}\.mp3$")
        self.assertEqual(key, cache_key("ru_RU-ruslan-medium", "Кот"))
        self.assertNotEqual(key, cache_key("ru_RU-ruslan-medium", "Пёс"))
        self.assertNotEqual(key, cache_key("ru_RU-denis-medium", "Кот"))


if __name__ == "__main__":
    unittest.main()
