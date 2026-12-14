import { getVideoById, canViewVideo } from "./store.js";
import {
    ensurePreviewStrip,
    PREVIEW_STRIP_SEGMENTS,
} from "./videoProcessor.js";

export function registerPreviewStripRoute(app, { getUserFromSession, previewStripUrl }) {
    app.get("/api/videos/:id/preview-strip", async (req, res) => {
        const sessionUser = getUserFromSession(req);
        const v = getVideoById(req.params.id);
        if (!v || v.status === "ended") {
            return res.status(404).json({ error: "Not found" });
        }
        if (!canViewVideo(v, sessionUser?.id)) {
            return res.status(404).json({ error: "Not found" });
        }
        if (v.status === "live") {
            return res.json({ ready: false, reason: "live" });
        }

        if (v.preview_strip_path) {
            return res.json({
                ready: true,
                url: previewStripUrl(v),
                segments: PREVIEW_STRIP_SEGMENTS,
            });
        }

        const result = await ensurePreviewStrip(v.id);
        if (result.ok) {
            const fresh = getVideoById(v.id);
            return res.json({
                ready: true,
                url: previewStripUrl(fresh),
                segments: result.segments ?? PREVIEW_STRIP_SEGMENTS,
            });
        }
        if (result.reason === "no_source") {
            return res.json({ ready: false, reason: "no_source" });
        }
        return res.status(503).json({
            ready: false,
            reason: result.reason || "unavailable",
        });
    });
}
