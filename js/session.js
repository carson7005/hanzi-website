"use strict";
/* Starting, scoring and ending a practice round (shared by all practice types). */
function shuffle(a){ for(let i=a.length-1;i>0;i--){ const j=Math.floor(Math.random()*(i+1)); [a[i],a[j]]=[a[j],a[i]]; } return a; }

function startSession(){
  if(isQuizList()) return startQuiz(quizPool());
  if(isTranslatePractice()){ let t = translateItems(); if($("optShuffle").checked) t = shuffle(t.slice()); if(t.length) startTranslate(t); return; }
  const items = selectedItems(), mode = $("optMode").value;
  if(mode==="sets") return startSets(setsWords(items));
  let list = mode==="learn" ? items.filter(isNew) : items;       // every word starts as a quiz; "Learn" is optional per word
  if($("optShuffle").checked) list = shuffle(list.slice());
  if(!list.length) return;
  list = list.map(it => ({...it}));
  const p = profile.settings.practice;
  if(p==="pinyin") startPinyin(list, true);
  else if(p==="listen") profile.settings.lans==="write" ? startDrill(list, true, "listen") : startPinyin(list, true, "listen");
  else startDrill(list, true);
}

/* ---------------- Learn in small sets (like Quizlet Learn) ----------------
   The words are split into sets of about SET_SIZE. A set keeps cycling, reshuffled each pass, until every
   word in it has been answered clean SET_NEED times in a row (a hint or miss resets that word), which also masters it. New words open with the Learn
   lesson (writing) or the study card (pinyin). A checkpoint follows each set. Every REVIEW_EVERY sets, a review
   round tests up to REVIEW_SIZE random words from the earlier sets (missed ones repeat until right once).
   After the last set, an optional final review goes through every word once. */
const SET_SIZE = 6, SET_NEED = MASTER_STREAK, REVIEW_EVERY = 2, REVIEW_SIZE = 8;
const setsWords = items => { const left = items.filter(it => !isMastered(it.word)); return left.length ? left : items; };
const setsCount = n => Math.ceil(n / SET_SIZE);
function startSets(list){
  if(!list.length) return;
  if($("optShuffle").checked) list = shuffle(list.slice());
  const size = Math.ceil(list.length / setsCount(list.length)), groups = [];
  for(let i=0; i<list.length; i+=size) groups.push(list.slice(i, i+size));
  const S = { groups, gi:0, got:{}, review:null, final:false, finalStart:0 };
  const first = setsPass(groups[0], true), p = profile.settings.practice;
  if(p==="pinyin") startPinyin(first, true, undefined, S);
  else if(p==="listen") profile.settings.lans==="write" ? startDrill(first, true, "listen", S) : startPinyin(first, true, "listen", S);
  else startDrill(first, true, undefined, S);
}
/* One pass through some words. On a set's first pass, new words get the lesson / study card first. */
function setsPass(items, first, review){
  const p = items.map(it => ({ ...it, phase:undefined, learned:false, again:0, study:false, review:!!review }));
  if(!first) shuffle(p);
  if(first && !isListenPractice()) p.forEach(it => { if(!isNew(it)) return;
    if(profile.settings.practice==="pinyin") it.study = true; else { it.phase = "learn"; it.learned = true; } });
  const prev = deck[deck.length-1];
  if(p.length>1 && prev && p[0].word===prev.word) [p[0], p[1]] = [p[1], p[0]];     // never the same word twice in a row
  return p;
}
/* Review words: older sets first (the set just finished was drilled a moment ago), topped up from it if needed. */
function reviewWords(S){
  const older = shuffle(S.groups.slice(0, S.gi).flat()), recent = shuffle(S.groups[S.gi].slice());
  return older.concat(recent).slice(0, Math.min(REVIEW_SIZE, older.length + recent.length));
}
const reviewDue = S => (S.gi+1) % REVIEW_EVERY === 0 && S.gi+1 < S.groups.length;
/* Called after each scored answer. ok = a clean result (from memory, no hints, not straight after a lesson).
   Same rule as mastery: a word leaves its set after SET_NEED clean answers in a row, so a finished set means mastered. */
function setsResult(word, ok){
  const S = sess && sess.sets; if(!S || S.final) return;
  if(S.review){ const R = S.review; if(!(word in R.first)) R.first[word] = ok; R.ok[word] = ok; return; }
  S.got[word] = ok ? (S.got[word]||0) + 1 : 0;
}
/* Replaces the "Word 3 of 12" counter and progress bar while learning in sets (or labels a quiz). */
function setsHUD(countId, barId){
  if(sess && sess.quiz){ $(countId).textContent = `Quiz · ${Math.min(idx+1, deck.length)} of ${deck.length}`; return; }
  const S = sess && sess.sets; if(!S) return;
  if(S.final){
    const n = deck.length - S.finalStart, k = idx - S.finalStart;
    $(countId).textContent = `Final review · ${k+1} of ${n}`; $(barId).style.width = (k/n*100)+"%"; return;
  }
  if(S.review){
    const R = S.review, done = R.words.filter(it => R.ok[it.word]).length;
    $(countId).textContent = `Review of earlier sets · ${done}/${R.words.length} remembered`;
    $(barId).style.width = (done / R.words.length * 100)+"%"; return;
  }
  const g = S.groups[S.gi], done = g.filter(it => (S.got[it.word]||0) >= SET_NEED).length;
  const pts = g.reduce((a, it) => a + Math.min(SET_NEED, S.got[it.word]||0), 0);
  $(countId).textContent = `Set ${S.gi+1} of ${S.groups.length} · ${done}/${g.length} learned`;
  $(barId).style.width = (pts / (g.length*SET_NEED) * 100)+"%";
}
function resumeDrill(){ if(sess.engine==="pinyin"){ show("pstage"); showPin(); } else { show("stage"); showItem(); } }
/* The engines call this when they run out of cards: queue another pass, show a checkpoint, or end. */
function deckDone(){
  const S = sess.sets;
  if(!S || S.final) return endSession(false);
  if(S.review){
    const left = S.review.words.filter(it => !S.review.ok[it.word]);
    if(left.length){ deck.push(...setsPass(left, false, true)); resumeDrill(); return; }
    return setsCheckpoint(true);
  }
  const left = S.groups[S.gi].filter(it => (S.got[it.word]||0) < SET_NEED);
  if(left.length){ deck.push(...setsPass(left, false)); resumeDrill(); return; }
  setsCheckpoint(false);
}
function setsCheckpoint(afterReview){
  const S = sess.sets, g = S.groups[S.gi], last = S.gi+1 >= S.groups.length, all = S.groups.flat();
  const review = !afterReview && reviewDue(S);
  const chips = (items, cls) => `<div class="words">${items.map(it => `<span class="w ${typeof cls==="function" ? cls(it) : cls}" title="${esc(it.english||it.pinyin||"")}">${esc(it.word)}</span>`).join("")}</div>`;
  let head, body;
  if(afterReview){
    const R = S.review, firstTry = R.words.filter(it => R.first[it.word]).length;
    head = "Review done";
    body = `<div class="sub">${firstTry} of ${R.words.length} remembered on the first try${firstTry<R.words.length ? " (yellow ones needed another go)" : ""}:</div>
      ${chips(R.words, it => R.first[it.word] ? "m" : "h")}`;
  } else {
    head = last ? "All sets done!" : `Set ${S.gi+1} of ${S.groups.length} done`;
    body = `<div class="sub">You got each of these clean ${SET_NEED} times in a row, so they\u2019re all mastered:</div>${chips(g, "m")}`;
  }
  body += last ? `<div style="margin-top:12px">Finish with a final review: every word from this session once, mixed up.</div>`
       : review ? `<div style="margin-top:12px">Quick check before set ${S.gi+2}: ${Math.min(REVIEW_SIZE, S.groups.slice(0, S.gi+1).flat().length)} random words from the sets so far, to make sure they've stuck.</div>`
       : `<div class="sub" style="margin-top:14px">Next set:</div>${chips(S.groups[S.gi+1], "")}`;
  playSound("clean");
  $("summary").innerHTML = `<h2 class="sec" style="font-size:20px">${head}</h2>${body}
    <div class="row" style="margin-top:16px">
      <button class="primary" id="setGo">${last ? `Final review (${all.length} words)` : review ? "Start review →" : `Start set ${S.gi+2} →`}</button>
      <button id="setEnd">${last ? "Finish" : "End session"}</button>
    </div>`;
  show("summary");
  $("setGo").onclick = () => {
    if(last){ S.review = null; S.final = true; S.finalStart = deck.length; deck.push(...setsPass(all, false)); }
    else if(review){ const words = reviewWords(S); S.review = { words, ok:{}, first:{} }; deck.push(...setsPass(words, false, true)); }
    else { S.review = null; S.gi++; deck.push(...setsPass(S.groups[S.gi], true)); }
    resumeDrill();
  };
  $("setEnd").onclick = () => endSession(false);
  $("setGo").focus({preventScroll:true});
}

function record(word, result, map = profile.progress){      // result: clean | hinted | failed
  profile.backup.changes = (profile.backup.changes||0) + 1;
  const key = PROGRESS_KEYS.find(k => profile[k]===map);      // another tab may have saved newer progress for this word
  if(key){ try{ const saved = (JSON.parse(localStorage.getItem(STORE_KEY)||"null")||{})[key]||{}, o = saved[word];
    if(o && fixTs(o.ts) > ((map[word]&&map[word].ts)||0)){ o.ts = fixTs(o.ts); map[word] = o; } }catch(e){} }
  const s = map[word] || (map[word] = { seen:0, clean:0, hinted:0, failed:0, streak:0, last:null, ts:0 });
  s.seen++; s[result]++; s.last = result; s.ts = Date.now();
  s.streak = result==="clean" ? s.streak+1 : 0;
  if(s.streak >= MASTER_STREAK) s.mastered = true;               // mastery stays even if a later try slips
}
/* One line for the verdict: how close the word is to being mastered. */
function streakNote(word, map){
  const s = map[word]; if(!s) return "";
  if(s.streak >= MASTER_STREAK) return s.streak===MASTER_STREAK ? "Mastered!" : `Mastered (${s.streak} clean in a row).`;
  if(s.mastered) return s.streak > 0 ? "Still mastered." : "Still mastered. This one could use a quick review.";
  if(s.streak > 0) return `${MASTER_STREAK - s.streak===1 ? "One more clean round" : (MASTER_STREAK - s.streak)+" more clean rounds"} to master it.`;
  return `Streak reset. Get it clean ${MASTER_STREAK} times in a row to master it.`;
}

function endSession(silent){
  if(!sess || sess.saved) return; sess.saved = true;
  writers.forEach(w=>{ try{w.cancelQuiz();}catch(e){} });
  const total = sess.clean + sess.hinted + sess.failed;
  if(window.speechSynthesis) speechSynthesis.cancel();
  if(total){ profile.sessions.push({ ts:Date.now(), type:sess.type, list:sess.list, clean:sess.clean, hinted:sess.hinted, failed:sess.failed });
    profile.sessions = profile.sessions.slice(-50); saveDB(); }
  if(sess.quiz){ saveQuiz(); if(!silent) quizSummary(); return; }
  if(silent) return;
  const pct = total ? Math.round(sess.clean/total*100) : 0;
  const s = $("summary");
  sess.review = [...new Map(sess.review.map(r => [r.it.word, r])).values()];   // a word can be missed more than once in a round
  if(sess.sets){ const m = mapFor(sess.type); sess.review = sess.review.filter(r => (m[r.it.word]||{}).last !== "clean"); }   // got right later in the sets: nothing to review
  s.innerHTML = `<h2 class="sec" style="font-size:20px">Round complete</h2>
    <div>${sess.clean} clean · ${sess.hinted} with hints · ${sess.failed} missed — ${pct}% clean.</div>
    ${sess.review.length ? `<div style="margin-top:12px" class="sub">Words to review:</div><ul>${sess.review.map(r=>`<li class="${r.result==="hinted"?"y":""}">${esc(r.it.word)} · ${esc(r.it.english||r.it.pinyin)}</li>`).join("")}</ul>` : `<div style="margin-top:8px">Nothing to review — nice work.</div>`}
    <div class="row" style="margin-top:16px">
      ${sess.review.length ? `<button class="primary" id="sRetry">Drill these words</button>` : ""}
      <button id="sHome">Back to progress</button>
    </div>${guestReminder(total)}`;
  show("summary");
  if($("gSignIn")) $("gSignIn").onclick = () => Cloud.signIn();
  if(sess.review.length){
    const r = [...new Map(sess.review.map(x => [x.it.word, {...x.it, phase:undefined, again:false, learned:false}])).values()];
    const t = sess.type, eng = sess.engine;
    $("sRetry").onclick = () => t==="translate" ? startTranslate(r)
      : t==="listen" ? (eng==="write" ? startDrill(r, false, "listen") : startPinyin(r, false, "listen"))
      : t==="pinyin" ? startPinyin(r) : startDrill(r);
  }
  $("sHome").onclick = () => renderHome();
}

/* One-time nudge for guests on the end-of-round screen. */
function guestReminder(total){
  if(!total || profile.settings.reminded || typeof Cloud==="undefined" || !Cloud.enabled() || Cloud.user()) return "";
  profile.settings.reminded = true; saveDB();
  return `<div class="guest-note"><span>Sign in to keep this progress on all your devices.</span>
    <button class="primary" id="gSignIn">Sign in with Google</button></div>`;
}

/* ---------------- Final Review quizzes ----------------
   QUIZ_SIZE random words (or sentences) from the sections picked, no repeats, no Learn. Only a clean answer scores;
   a hint, Show answer or Skip marks the word missed. Answers still count toward mastery like any practice.
   Each finished quiz is saved (score + missed words) and shown in place of the progress grid. */
const QUIZ_SIZE = 20, QUIZ_KEEP = 50;
let nextQuiz = null;                                   // picked up by the engine that starts next
const takeQuiz = () => { const q = nextQuiz; nextQuiz = null; return q; };
const isQuizList = () => !!(curList && curList.parts);
function startQuiz(items, retake){
  const pick = shuffle(items.slice()).slice(0, retake ? items.length : QUIZ_SIZE).map(it => ({ ...it, phase:undefined, learned:false, again:0 }));
  if(!pick.length) return;
  nextQuiz = { retake: !!retake, size: pick.length };
  const p = profile.settings.practice;
  if(p==="translate") startTranslate(pick);
  else if(p==="pinyin") startPinyin(pick, true);
  else if(p==="listen") profile.settings.lans==="write" ? startDrill(pick, true, "listen") : startPinyin(pick, true, "listen");
  else startDrill(pick, true);
}
const quizMissed = () => [...new Map(sess.review.map(r => [r.it.word, r])).values()];
function saveQuiz(){
  const n = sess.clean + sess.hinted + sess.failed; if(!n || sess.quiz.savedTs) return;
  const q = { ts: Date.now(), type: sess.type, score: sess.clean, n, size: sess.quiz.size, retake: sess.quiz.retake,
              missed: quizMissed().map(r => [r.it.word, r.result==="hinted" ? 1 : 2]) };
  sess.quiz.savedTs = q.ts;
  profile.quizzes = (profile.quizzes || []).concat(q).slice(-QUIZ_KEEP); saveDB();
}
const quizPct = q => q.n ? Math.round(q.score / q.n * 100) : 0;
function quizSummary(){
  const n = sess.clean + sess.hinted + sess.failed, missed = quizMissed(), size = sess.quiz.size;
  const head = !n ? "Quiz ended" : n < size ? `Quiz ended early: ${sess.clean} / ${n} answered` : `Quiz done: ${sess.clean} / ${n}`;
  $("summary").innerHTML = `<h2 class="sec" style="font-size:20px">${head}${n ? ` <span class="sub">(${Math.round(sess.clean/n*100)}%)</span>` : ""}</h2>
    ${!n ? `<div class="sub">Nothing was answered, so this quiz wasn't saved.</div>`
      : missed.length ? `<div class="sub" style="margin-top:8px">Not completed (${missed.length}). Yellow = right with help:</div>
          <ul class="qmiss">${missed.map(r => `<li class="${r.result==="hinted"?"y":""}"><span class="han">${esc(r.it.word)}</span> ${r.it.pinyin ? `<span class="py">${esc(r.it.pinyin)}</span>` : ""} ${esc(r.it.english||"")}</li>`).join("")}</ul>`
      : `<div style="margin-top:8px">Every one clean. Nice work.</div>`}
    <div class="row" style="margin-top:16px">
      ${missed.length ? `<button class="primary" id="qzRetake">Retake missed words (${missed.length})</button>` : ""}
      <button ${missed.length ? "" : 'class="primary"'} id="qzNew">New quiz</button>
      <button id="qzHome">Home</button>
    </div>${guestReminder(n)}`;
  show("summary");
  if($("gSignIn")) $("gSignIn").onclick = () => Cloud.signIn();
  if(missed.length) $("qzRetake").onclick = () => startQuiz(missed.map(r => r.it), true);
  $("qzNew").onclick = () => startQuiz(quizPool());
  $("qzHome").onclick = () => renderHome();
  (missed.length ? $("qzRetake") : $("qzNew")).focus({preventScroll:true});
}
