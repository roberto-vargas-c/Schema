/** Board chat: shared by the API routes and the chat panel. */

export const CHAT_AUDIO_MAX_MS = 2 * 60 * 1000;
export const CHAT_AUDIO_MAX_BYTES = 3 * 1024 * 1024;

export type ChatMessageT = {
  id: string;
  body: string;
  createdAt: string;
  author: { id: string; name: string; color: string; avatar: string | null };
  /** Where to play the voice note from (add the share token when there is one), or null for text. */
  audioUrl: string | null;
  audioMs: number | null;
};

type Row = {
  id: string; body: string; audioType: string | null; audioMs: number | null; createdAt: Date;
  author: { id: string; name: string; color: string; avatarVersion: number | null };
};

export function toChatMessage(boardId: string, m: Row, avatarUrl: (u: { id: string; avatarVersion?: number | null }) => string | undefined): ChatMessageT {
  return {
    id: m.id,
    body: m.body,
    createdAt: m.createdAt.toISOString(),
    author: { id: m.author.id, name: m.author.name, color: m.author.color, avatar: avatarUrl(m.author) ?? null },
    audioUrl: m.audioType ? `/api/boards/${boardId}/chat/${m.id}/audio` : null,
    audioMs: m.audioMs,
  };
}
