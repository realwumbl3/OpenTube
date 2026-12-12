import { getVideoById, canViewVideo } from "./store.js";
import {
    ensurePreviewStrip,
    PREVIEW_STRIP_SEGMENTS,
} from "./videoProcessor.js";

/**
 * GET /api/videos/:id/preview-strip
 *
 * Response shapes (always JSON):
 *   200 { ready: true, url, segments }
 *   200 { ready: false, reason: "live" | "processing" | "no_source" }  — final, don't retry
 *   404 { ready: false, reason: "not_found", error }                    — missing or not viewable
 *   503 { ready: false, reason, error } + Retry-After                  — generation failed
 *   500 { ready: false, reason: "internal", error }
 *
 * Private videos 404 for non-owners, exactly like the /media route, so the
 * endpoint can't be used to probe for their existence.
 */
export function registerPreviewStripRoute(app, { getUserFromSession, previewStripUrl }) {
    app.get("/api/videos/:id/preview-strip", async (req, res) => {
        // Responses can carry owner-only media URLs; never let a shared cache keep them.
        res.set("Cache-Control", "private, no-store");
        res.set("Vary", "Cookie");

        const notFound = () =>
            res.status(404).json({ ready: false, reason: "not_found", error: "Not found" });

        const id = req.params.id;
        if (typeof id !== "string" || !id || id.length > 128) return notFound();

        try {
            const sessionUser = getUserFromSession(req);
            const v = getVideoById(id);
            if (!v || v.status === "ended" || !canViewVideo(v, sessionUser?.id)) {
                return notFound();
            }
            if (v.status === "live") {
                return res.json({ ready: false, reason: "live" });
            }
            if (v.status !== "ready") {
                return res.json({
                    ready: false,
                    reason: v.status === "failed" ? "no_source" : "processing",
                });
            }

            // ensurePreviewStrip short-circuits when the sprite already exists on disk,
            // and rebuilds it when the stored path points at a missing file.
            const result = await ensurePreviewStrip(v.id);
            if (result.ok) {
                const url = previewStripUrl(getVideoById(v.id) || v);
                if (url) {
                    return res.json({
                        ready: true,
                        url,
                        segments: result.segments ?? PREVIEW_STRIP_SEGMENTS,
                    });
                }
            }
            if (result.reason === "no_source" || result.reason === "not_found") {
                return res.json({ ready: false, reason: "no_source" });
            }
            if (result.reason === "not_ready") {
                return res.json({ ready: false, reason: "processing" });
            }
            res.set("Retry-After", "300");
            return res.status(503).json({
                ready: false,
                reason: result.reason || "unavailable",
                error: "Preview strip unavailable",
            });
        } catch (err) {
            console.error("preview-strip route failed", id, err?.message || err);
            return res
                .status(500)
                .json({ ready: false, reason: "internal", error: "Internal error" });
        }
    });
}
