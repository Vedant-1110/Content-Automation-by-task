import { Router, Request, Response } from 'express';
import {
  processMetaCommentEvent,
  verifyMetaWebhookSignature,
} from '../services/comment-to-dm.service.js';

const router = Router();
export let lastWebhookEventAt: string | null = null;
export let lastWebhookVerifiedAt: string | null = null;

// Meta Webhook Verification (GET)
router.get('/', (req: Request, res: Response) => {
  const mode = req.query['hub.mode'];
  const token = req.query['hub.verify_token'];
  const challenge = req.query['hub.challenge'];
  const expectedToken = process.env.META_WEBHOOK_VERIFY_TOKEN?.trim();

  if (mode === 'subscribe' && (!expectedToken || token === expectedToken) && typeof challenge === 'string') {
    lastWebhookVerifiedAt = new Date().toISOString();
    res.status(200).send(challenge);
    return;
  }
  res.sendStatus(403);
});

// Meta Webhook Event Receiver (POST)
router.post('/', (req: Request, res: Response) => {
  lastWebhookEventAt = new Date().toISOString();
  const appSecret = process.env.META_APP_SECRET?.trim() || process.env.FACEBOOK_APP_SECRET?.trim() || '';
  const signature = req.header('x-hub-signature-256');
  if (appSecret && signature) {
    const raw = (req as Request & { rawBody?: Buffer }).rawBody ?? JSON.stringify(req.body);
    if (!verifyMetaWebhookSignature(raw, signature, appSecret)) {
      res.sendStatus(403);
      return;
    }
  }

  // Acknowledge immediately per Meta webhook requirements
  res.sendStatus(200);

  const body = req.body as {
    object?: string;
    entry?: Array<{
      id?: string;
      changes?: Array<{
        field?: string;
        value?: {
          id?: string;
          comment_id?: string;
          text?: string;
          message?: string;
          item?: string;
          verb?: string;
          media?: { id?: string };
          post_id?: string;
          from?: { id?: string; username?: string; name?: string };
        };
      }>;
    }>;
  };

  if (!Array.isArray(body?.entry)) return;

  const platform = body.object === 'instagram' ? 'INSTAGRAM' : body.object === 'page' ? 'FACEBOOK' : null;
  if (!platform) return;

  for (const entry of body.entry) {
    const accountExternalId = entry.id;
    if (!accountExternalId || !Array.isArray(entry.changes)) continue;
    for (const change of entry.changes) {
      if (change.field !== 'comments' && change.field !== 'feed') continue;
      const val = change.value;
      if (val?.verb === 'remove') continue;
      if (change.field === 'feed' && val?.item && val.item !== 'comment') continue;
      const commentId = val?.id || val?.comment_id;
      const commentText = val?.text || val?.message;
      if (!commentId || !commentText) continue;

      void processMetaCommentEvent({
        platform,
        accountExternalId,
        commentId,
        postId: val?.media?.id || val?.post_id,
        commentText,
        commenterId: val?.from?.id,
        commenterName: val?.from?.username || val?.from?.name,
      }).catch((err) => console.error('[MetaWebhook] process error:', err));
    }
  }
});

export default router;
