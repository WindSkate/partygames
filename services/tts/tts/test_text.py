import unittest

from tts.text import CHUNK_LENGTH, MAX_LENGTH, cache_key, chunks, normalise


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


class ChunksTest(unittest.TestCase):
    def test_splits_sentences(self) -> None:
        self.assertEqual(
            chunks("Добро пожаловать! Вы — корреспонденты. Готовы?"),
            ["Добро пожаловать!", "Вы — корреспонденты.", "Готовы?"],
        )

    def test_keeps_a_headline_whole(self) -> None:
        self.assertEqual(chunks("Ёжик в тумане выиграл выборы"), ["Ёжик в тумане выиграл выборы"])

    def test_cuts_a_long_sentence_at_a_comma(self) -> None:
        sentence = ", ".join(["кот съел маршрутку"] * 20) + "."
        parts = chunks(sentence)
        self.assertGreater(len(parts), 1)
        self.assertTrue(all(len(part) <= CHUNK_LENGTH for part in parts))
        self.assertTrue(all(part.endswith(",") for part in parts[:-1]))
        self.assertEqual(" ".join(parts), sentence)

    def test_cuts_at_a_space_without_commas(self) -> None:
        parts = chunks("слово " * 80)
        self.assertTrue(all(len(part) <= CHUNK_LENGTH and part.endswith("слово") for part in parts))

    def test_cuts_a_word_longer_than_a_chunk(self) -> None:
        parts = chunks("а" * 450)
        self.assertEqual([len(part) for part in parts], [CHUNK_LENGTH, CHUNK_LENGTH, 50])

    def test_empty_gives_nothing(self) -> None:
        self.assertEqual(chunks("  "), [])


class CacheKeyTest(unittest.TestCase):
    def test_depends_on_voice_and_text(self) -> None:
        key = cache_key("kokoro-ru-dima", "Кот")
        self.assertRegex(key, r"^tts/[a-f0-9]{64}\.mp3$")
        self.assertEqual(key, cache_key("kokoro-ru-dima", "Кот"))
        self.assertNotEqual(key, cache_key("kokoro-ru-dima", "Пёс"))
        self.assertNotEqual(key, cache_key("kokoro-ru-sveta", "Кот"))


if __name__ == "__main__":
    unittest.main()
