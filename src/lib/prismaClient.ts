// A Prisma client over the plain `pg` driver. Shared by the web app and the realtime server.
import { PrismaClient } from "@prisma/client";
import { PrismaPg } from "@prisma/adapter-pg";

/**
 * Columns that hold whole files or whole boards. They are left out of every query that doesn't ask for them by name
 * (`select: { content: true }`), reads and the rows that writes hand back alike. The database host bills, and on its free plan
 * caps, every byte that leaves it: a board row read "whole" to check who may open it used to bring the board's entire
 * contents along, on every request.
 */
export const HEAVY_COLUMNS = {
  board: { content: true, preview: true },
  boardVersion: { content: true },
  asset: { data: true, thumb: true },
  user: { avatar: true },
  chatMessage: { audio: true },
  boardTemplate: { elements: true },
  comfyWorkflow: { graph: true },
} as const;

export function makePrisma(connectionString: string) {
  return new PrismaClient({ adapter: new PrismaPg({ connectionString }), omit: HEAVY_COLUMNS });
}

/** The client as the app uses it: its row types leave out HEAVY_COLUMNS too, so reading one without selecting it doesn't compile. */
export type Db = ReturnType<typeof makePrisma>;
