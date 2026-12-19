import { ActivityImportError, importActivityDatabase, MAX_IMPORT_BYTES } from "@/lib/server/backup";
import type { ActivityImportResponse } from "@/lib/desk";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function POST(request: Request) {
  try {
    const form = await request.formData();
    const file = form.get("file");
    if (!file || typeof file === "string") {
      return Response.json(
        { success: false, error: "Choose a SQLite .db file to import." } satisfies ActivityImportResponse,
        { status: 400 },
      );
    }
    if (file.size === 0) {
      return Response.json(
        { success: false, error: "The selected file is empty." } satisfies ActivityImportResponse,
        { status: 400 },
      );
    }
    if (file.size > MAX_IMPORT_BYTES) {
      return Response.json(
        {
          success: false,
          error: `The database file is too large (maximum ${MAX_IMPORT_BYTES / 1024 / 1024} MB).`,
        } satisfies ActivityImportResponse,
        { status: 413 },
      );
    }

    const summary = await importActivityDatabase(new Uint8Array(await file.arrayBuffer()));
    return Response.json({ success: true, summary } satisfies ActivityImportResponse);
  } catch (error) {
    if (error instanceof ActivityImportError) {
      return Response.json(
        { success: false, error: error.message } satisfies ActivityImportResponse,
        { status: 400 },
      );
    }
    console.error("Database import failed", error);
    return Response.json(
      {
        success: false,
        error: error instanceof Error ? error.message : "Could not import the database.",
      } satisfies ActivityImportResponse,
      { status: 500 },
    );
  }
}
