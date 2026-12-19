/**
 * What the agent knows about X. Sources are in PLAN.md.
 *
 * RUBRIC is our own editorial scale. Its order follows the weights X publishes
 * in xai-org/x-algorithm (home-mixer/params/param.rs, read 14 Dec 2026): shares,
 * replies, quotes and follows count for far more than likes, and "not
 * interested" counts heavily against. X applies its weights to its own
 * predictions for each reader, so our score compares drafts with each other.
 * It does not predict reach.
 */
export const RUBRIC = { share: 3, reply: 3, quote: 2, follow: 2, stop: 2, like: 1, annoy: -4 };

export const FORMATS = {
  lesson: 'One thing learned the hard way, told with one concrete detail. Ends on the lesson, not a pitch.',
  take: 'A position some informed people would argue with, plus the reason for it. Never rage bait.',
  how_to: 'A specific result and the exact steps to get it. Useful enough to send to a colleague.',
  list: 'A short list where every line earns its place. No filler items.',
  teardown: 'A real, public example taken apart: what it does, why it works, what to copy.',
  question: 'A question the audience has a real opinion on, with your own answer first.',
  proof: 'A checkable fact from the brand file and what it means for the reader.',
  build_note: 'What changed in the product and the customer problem behind it.',
};

export const WRITING = `How good posts on X are written:
- The first line decides everything. Open with a number, a mistake, a surprise, a before and after, or a claim someone could disagree with. No warm-up.
- One idea per post. One concrete detail beats three adjectives.
- If nobody could disagree with it and nobody would send it to a colleague, it is not worth posting.
- Short lines. Plain words. Line breaks where a reader would breathe.
- Sound like a person who does this work, not like a brand account.
- End when the point is made. No "thoughts?", no "agree?", no summary line.
- No hashtags. No emoji unless the voice guide uses them. No links in the post body.
- Avoid the patterns that read as machine-written: "It's not X, it's Y", "Here's the thing", "Let that sink in", rule-of-three lists, rhetorical question then answer, dramatic one-word lines, em dashes.`;

export const TRUTH = `Truth rules. These override everything else:
- A number, customer, result or product capability may only come from the facts list or from what the owner typed for this request.
- Never invent a story, customer, conversation, test or experience. The account belongs to a real business, so "we cut churn by 30%" is a lie unless it is in the facts.
- With no fact to lean on, write an opinion, a method or a question instead. Those need no proof.
- Company claims (testimonials, "trusted by") must read as the company's claims.
- Do not name or tag other people or companies in a negative way.`;
