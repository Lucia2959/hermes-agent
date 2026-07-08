"""Test that Telegram voice messages set the correct MessageType for STT transcription.

Related issue: #16185 - Telegram voice messages not transcribed automatically.

The gateway's STT pipeline (gateway/run.py) routes voice/audio messages through
_enrich_message_with_transcription only when event.message_type is MessageType.VOICE
or MessageType.AUDIO. Without this, voice messages are cached but never transcribed.
"""
import pytest
from unittest.mock import AsyncMock, MagicMock, patch
from plugins.platforms.telegram.adapter import TelegramAdapter
from gateway.platforms.base import MessageType


@pytest.fixture
def telegram_adapter():
    """Create a TelegramAdapter instance for testing."""
    with patch("plugins.platforms.telegram.adapter.TelegramAdapter.__init__", return_value=None):
        adapter = TelegramAdapter.__new__(TelegramAdapter)
        adapter.name = "telegram"
        adapter._max_doc_bytes = 20 * 1024 * 1024
        adapter._telegram_media_size_allowed = MagicMock(return_value=(True, None))
        return adapter


@pytest.mark.asyncio
async def test_voice_message_sets_message_type(telegram_adapter):
    """Verify that voice messages set event.message_type to MessageType.VOICE."""
    from gateway.platforms.base import MessageEvent, Source

    # Mock message and file
    msg = MagicMock()
    msg.voice = MagicMock()
    msg.voice.file_size = 100000
    msg.audio = None
    msg.video = None
    msg.photo = None
    msg.document = None
    msg.caption = ""

    # Mock get_file and download
    file_obj = AsyncMock()
    file_obj.download_as_bytearray = AsyncMock(return_value=bytearray(b"mock audio data"))
    msg.voice.get_file = MagicMock(return_value=file_obj)

    # Mock cache function
    cached_path = "/tmp/test_cached_voice.ogg"
    with patch("plugins.platforms.telegram.adapter.cache_audio_from_bytes", return_value=cached_path):
        event = MessageEvent(
            text="",
            source=Source(platform="telegram", chat_id=12345, user_id=67890),
            message_type=None,  # Initially None
        )

        # Call _media_message_type (tested directly)
        message_type = telegram_adapter._media_message_type(msg)
        assert message_type == MessageType.VOICE, (
            f"Expected MessageType.VOICE for voice message, got {message_type}"
        )


@pytest.mark.asyncio
async def test_audio_file_sets_message_type(telegram_adapter):
    """Verify that audio file messages set event.message_type to MessageType.AUDIO."""
    from gateway.platforms.base import MessageEvent, Source

    # Mock message
    msg = MagicMock()
    msg.voice = None
    msg.audio = MagicMock()
    msg.audio.file_size = 200000
    msg.video = None
    msg.photo = None
    msg.document = None
    msg.caption = ""

    # Mock get_file and download
    file_obj = AsyncMock()
    file_obj.download_as_bytearray = AsyncMock(return_value=bytearray(b"mock audio data"))
    msg.audio.get_file = MagicMock(return_value=file_obj)

    # Mock cache function
    cached_path = "/tmp/test_cached_audio.mp3"
    with patch("plugins.platforms.telegram.adapter.cache_audio_from_bytes", return_value=cached_path):
        event = MessageEvent(
            text="",
            source=Source(platform="telegram", chat_id=12345, user_id=67890),
            message_type=None,
        )

        # Call _media_message_type
        message_type = telegram_adapter._media_message_type(msg)
        assert message_type == MessageType.AUDIO, (
            f"Expected MessageType.AUDIO for audio file, got {message_type}"
        )


@pytest.mark.asyncio
async def test_media_type_precedence(telegram_adapter):
    """Verify that voice takes precedence over audio when both are present."""
    from gateway.platforms.base import MessageType

    msg = MagicMock()
    msg.voice = MagicMock()
    msg.audio = MagicMock()
    msg.video = None
    msg.photo = None
    msg.document = None

    message_type = telegram_adapter._media_message_type(msg)
    assert message_type == MessageType.VOICE, (
        f"Expected MessageType.VOICE (voice takes precedence), got {message_type}"
    )