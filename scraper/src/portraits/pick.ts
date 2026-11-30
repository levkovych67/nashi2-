import { zodOutputFormat } from "@anthropic-ai/sdk/helpers/zod";
import type { BetaContentBlockParam, MessageCreateParamsNonStreaming as BetaCreateParams } from "@anthropic-ai/sdk/resources/beta/messages/messages";
import { z } from "zod";
import type { ClaudeClient } from "../claude/client.ts";
import type { CallUsage, TokenEstimate } from "../claude/cost.ts";
import { FALLBACK_BETA, usageOf } from "../claude/direct.ts";
import type { Config } from "../config.ts";
import type { PhotoCandidate } from "../sources/types.ts";

/**
 * `--claude-pick` (off by default, D-143 "prefer zero Claude"): when no deterministic source gave a portrait but the
 * artist's own Commons category has files that depict nobody known, Claude looks at up to six of them (400 px
 * thumbnails) and may pick one that is clearly a portrait photo. It cannot recognise a face and is told so: a pick
 * rests on the file being in the artist's category, its name and description, and on showing one person.
 */

export const MAX_PICK_IMAGES = 6;
const PICK_MAX_TOKENS = 4000;
/** Expected tokens of one pick: six small images (~300 tokens each), the text and the answer with low-effort thinking. */
export const PICK_TOKENS: TokenEstimate = { input: 3000, cacheRead: 0, output: 800 };

export const PortraitPick = z.object({
  candidateId: z.string().nullable(),
  confident: z.boolean(),
  reason: z.string(),
});
export type PortraitPick = z.infer<typeof PortraitPick>;

let format: { type: "json_schema"; schema: Record<string, unknown> } | undefined;
function pickFormat(): { type: "json_schema"; schema: Record<string, unknown> } {
  return (format ??= { type: "json_schema", schema: zodOutputFormat(PortraitPick).schema as Record<string, unknown> });
}

const SYSTEM = `Ти допомагаєш енциклопедії «Наші» знайти портрет митця. Тобі показують кілька файлів з категорії Wikimedia Commons, присвяченої цьому митцю, з назвами файлів і авторами. Обери один файл, лише якщо це явно фотографія чи портрет однієї людини, а назва файлу й підпис узгоджуються з іменем митця; афіші, обкладинки, групові фото, твори, будівлі, документи й пам'ятники не підходять. Ти не можеш упізнати людину за обличчям: не вдавай, що впізнаєш. Якщо жоден файл не підходить або є сумнів, поверни candidateId: null. confident: true лише коли сумніву немає. reason — одне коротке речення українською.`;

function fileName(url: string): string {
  try {
    return decodeURIComponent(new URL(url).pathname.split("/").pop() ?? url);
  } catch {
    return url;
  }
}

export function pickParams(artist: { name: string; wikidataId: string | null }, candidates: PhotoCandidate[], cfg: Pick<Config, "model">): BetaCreateParams {
  const content: BetaContentBlockParam[] = [{ type: "text", text: `Митець: ${artist.name}${artist.wikidataId ? ` (Вікідані ${artist.wikidataId})` : ""}. Файли з його категорії Commons:` }];
  for (const c of candidates.slice(0, MAX_PICK_IMAGES)) {
    content.push({ type: "text", text: `Кандидат ${c.id}: файл «${fileName(c.credit.sourceUrl)}», автор: ${c.credit.author ?? "невідомий"}` });
    content.push({ type: "image", source: { type: "url", url: c.thumbUrl ?? c.url } });
  }
  return {
    model: cfg.model,
    max_tokens: PICK_MAX_TOKENS,
    system: SYSTEM,
    messages: [{ role: "user", content }],
    output_config: { effort: "low", format: pickFormat() },
  } as BetaCreateParams;
}

/**
 * One direct request (with server-side fallbacks). The answer counts only when it is confident and names one of the
 * shown candidates; anything else (refusal, cut off, invalid, unsure) is no pick. SDK errors are left to the caller.
 */
export async function pickPortrait(
  artist: { name: string; wikidataId: string | null },
  candidates: PhotoCandidate[],
  cfg: Pick<Config, "model">,
  client: ClaudeClient,
): Promise<{ photo: PhotoCandidate | null; usage: CallUsage[]; reason: string }> {
  const shown = candidates.slice(0, MAX_PICK_IMAGES);
  const message = await client.beta.messages.create({ ...pickParams(artist, shown, cfg), betas: [FALLBACK_BETA], fallbacks: "default" } as BetaCreateParams);
  const usage = usageOf(message, "direct", cfg.model);
  if (message.stop_reason === "refusal" || message.stop_reason === "max_tokens") return { photo: null, usage, reason: `stop_reason: ${message.stop_reason}` };
  const text = (message.content as { type: string; text?: string }[]).filter((b) => b.type === "text").map((b) => b.text ?? "").join("");
  let parsed: PortraitPick;
  try {
    parsed = PortraitPick.parse(JSON.parse(text));
  } catch {
    return { photo: null, usage, reason: "невалідна відповідь" };
  }
  const photo = parsed.confident && parsed.candidateId ? (shown.find((c) => c.id === parsed.candidateId) ?? null) : null;
  return { photo, usage, reason: parsed.reason };
}
