import type { AgentStep } from "voice-agent";

/*
 * Models sometimes write "Added it." without having called anything. These find such words, so the model is asked
 * once more, and the user is told when an answer that says so still changed nothing.
 */

const PLAIN = "added|saved|recorded|logged|entered|updated|changed|edited|deleted|removed|created|sent|moved|booked|scheduled";
const DID = `(?:${PLAIN})`;
const ANY = `(?:${PLAIN}|set|marked|renamed|archived|cancell?ed|completed|posted|published|uploaded|shared|assigned|invited|submitted|ordered|sold|bought|paid|cleared|restored|closed|reopened)`;
const THEN = "\\b(?! (?:by|on|in|since|last|earlier|before|already)\\b)";   // a date or an "earlier" makes it a fact about the past
const DID_HI = "(?:जोड़|हटा|बदल|भेज|बना|(?:दर्ज|सेव|अपडेट|ऐड|एड|डिलीट|रिकॉर्ड) कर)";
const CLAIMS = [
  new RegExp(`(?:^|[.!\\n✓✅]\\s*)(?:ok(?:ay)?[,.]? |great[,.]? |sure[,.]? )?(?:all )?(?:done\\b(?=\\s*(?:[.!,:—-]|$))|(?:successfully )?${DID}${THEN})`, "iu"),
  new RegExp(`\\bi(?:['’]ve| have)?(?: just| now| also| successfully)* ${ANY}${THEN}`, "iu"),
  new RegExp(`(?<!\\b(?:nothing|none|not|if|once|after|until|when)\\b[^.!?\\n]{0,40})\\b(?:(?:has|have)(?: now| just)? been|(?:is|are) now)(?: now| just| successfully)* ${ANY}${THEN}`, "iu"),
  /\b(?:add|save|update|delete|remove|record|note|entry|set)\w* (?:kar|ho) (?:di(?:ya|ye|yi)?|ga(?:ya|yi|ye))\b/iu,
  new RegExp(`${DID_HI} (?:दिया|दी|दिए|दिये)`, "u"),
  /(?:दर्ज|सेव|अपडेट|ऐड|एड|डिलीट|रिकॉर्ड|जुड़|जोड़ा)(?: हो)? (?:गया|गई|गए|गये)/u,
  /^(?:हो गया|ho gaya)/iu,
];

/** Whether these words say that something was just done. */
export const claimsDone = (text: string) => CLAIMS.some((re) => re.test(text.replace(/\*\*/g, "")));

const OURS = new Set(["change_visual", "remember", "forget"]);   // they change something here, not in an app
export const changedSomething = (steps: AgentStep[]) => steps.some((s) => s.status === "done" && (s.changes || OURS.has(s.tool)));

const ASKS_BACK = [
  /(?<!\bi )\b(?:did|didn['’]?t|has|hasn['’]?t|have|haven['’]?t|was|wasn['’]?t|were)(?: you| it| that| this| they| the| my| all| both| everything)\b[^.!?\n]*\?\s*$/iu,
  new RegExp(`\\b(?:is|are) (?:it|that|this|they|all|both|everything)\\b[^.!?\\n]*\\b${ANY}\\b[^.!?\\n]*\\?\\s*$`, "iu"),
  /(?:\b(?:kiya|kar diya|ho gaya|hua)|किया|कर दिया|हो गया|हुआ|जोड़ा|जोड़ दिया)(?: (?:kya|na|hai|क्या|ना|है))*\s*\?\s*$/iu,
];
/** Whether the user only asks if something was done. */
export const asksBack = (question: string) => ASKS_BACK.some((re) => re.test(question));

/** What the model is told when its words say something was done and no tool did it. `earlier`: what other replies of this chat did. */
export const nothingRan = (earlier: string[]) => "Your words say that something was done, but nothing was changed by this reply: no tool did it. If the user wants it done now, call the tool for it now. "
  + "If you mean something that was done earlier, say that it was earlier. Otherwise say plainly that it was not done."
  + (earlier.length ? `\nAlready done in this chat, so never do these a second time:\n${earlier.map((d) => `- ${d}`).join("\n")}` : "");
