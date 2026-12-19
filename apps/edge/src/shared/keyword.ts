import { normaliseNote, type Category } from "./taxonomy.ts";

export const KEYWORDS: Record<Category, string[]> = {
  unclear_label: ["find", "where", "what does", "symbol", "icon", "star", "label", "word", "খুঁজে", "চিহ্ন", "বুঝতে", "kahan", "kya karta", "samajh"],
  small_target: ["tiny", "small", "missing it", "thumb", "tap", "next to", "ছোট", "আঙুল", "chhota", "ungli", "dab"],
  poor_contrast: ["faint", "read", "see", "grey", "gray", "dark", "colour", "color", "পড়া", "রং", "হালকা", "dikh", "halka", "nazar"],
  missing_feedback: ["nothing happened", "no message", "confirmation", "did it save", "কিছুই হলো না", "হলো কিনা", "kuch hua", "hua ya nahi", "pata nahi chala"],
  confusing_order: ["order", "list", "rows", "lost", "তালিকা", "ক্রম", "dhoondh"],
  too_much_motion: ["moving", "animation", "dizzy", "distract", "নড়াচড়া", "hil", "animation"],
  unrelated: ["win", "food", "venue", "luck", "jeetega", "dost", "দারুণ"],
};

export type KeywordResult = { status: "matched" | "no_issue" | "abstain"; category: Category | null; hits: number };

export function keywordClassify(note: string): KeywordResult {
  const n = normaliseNote(note);
  const scores = (Object.keys(KEYWORDS) as Category[]).map((c) => ({ c, hits: KEYWORDS[c].filter((k) => n.includes(k)).length }));
  scores.sort((a, b) => b.hits - a.hits);
  const top = scores[0]!;
  if (top.hits === 0 || top.hits === scores[1]!.hits) return { status: "abstain", category: null, hits: top.hits };
  return { status: top.c === "unrelated" ? "no_issue" : "matched", category: top.c, hits: top.hits };
}
