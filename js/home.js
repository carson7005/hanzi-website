"use strict";
/* Home screen: list picker, sections, progress panel. */
/* ---------------- Home: lists, sections, progress ---------------- */
function renderHome(){
  syncPracticeUI();
  const sel = $("listSel"); sel.innerHTML = "";
  const al = allLists();
  if(!curList || !al.includes(curList)) curList = al.find(l=>curList && l.id===curList.id) || al.find(l=>l.id===profile.settings.lastList) || al[0] || null;
  al.forEach(l => { const o = document.createElement("option"); o.value = l.id; o.textContent = `${l.name} (${l.items.length})`; sel.appendChild(o); });
  if(curList) sel.value = curList.id;
  const secs = curList ? [...new Set(curList.items.map(i=>i.section))] : [];
  const sameList = curList && renderHome.listId === curList.id;          // re-render of the same list (e.g. after a sync): keep the section filter
  activeSections = sameList ? new Set(secs.filter(s => activeSections.has(s))) : new Set(secs);
  if(sameList && !activeSections.size) activeSections = new Set(secs);
  renderHome.listId = curList ? curList.id : null;
  const box = $("sections"); box.innerHTML = "";
  secs.forEach(s => {
    const n = curList.items.filter(i=>i.section===s).length;
    const b = document.createElement("button"); b.className = "chip"; b.setAttribute("aria-pressed", String(activeSections.has(s))); b.textContent = `${s} (${n})`;
    b.onclick = () => { if(activeSections.has(s)){ activeSections.delete(s); b.setAttribute("aria-pressed","false"); } else { activeSections.add(s); b.setAttribute("aria-pressed","true"); } updateDeckInfo(); renderProgress(); };
    box.appendChild(b);
  });
  updateDeckInfo(); renderProgress(); show("screenHome");
}
const isPinyinPractice = () => profile.settings.practice === "pinyin";
const isTranslatePractice = () => profile.settings.practice === "translate";
const isListenPractice = () => profile.settings.practice === "listen";
const progMap = () => mapFor(profile.settings.practice || "write");   // each practice type is tracked separately
const stat = w => (progMap()[w] || null);
const isMastered = w => masteredStat(stat(w));
function selectedItems(){
  if(!curList) return [];
  const seen = new Set(), out = [];
  const weak = $("optMode").value === "weak";
  for(const it of curList.items){
    if(!activeSections.has(it.section) || seen.has(it.word)) continue;
    seen.add(it.word);
    if(weak && isMastered(it.word)) continue;
    out.push(it);
  }
  return out;
}
/* Everything a Final Review quiz can pick from: the selected sections, each word (or sentence) once. */
function quizPool(){
  if(!curList) return [];
  const src = isTranslatePractice() ? sentencesFor(curList) : curList.items;
  return [...new Map(src.filter(i => activeSections.has(i.section)).map(i => [i.word, i])).values()];
}
/* The words a drill would use right now: selected sections, then the Words option. */
function drillWords(){
  if(isTranslatePractice()) return translateItems();
  const items = selectedItems(), mode = $("optMode").value;
  return mode==="learn" ? items.filter(isNew) : mode==="sets" ? setsWords(items) : items;
}
const isNew = it => { const s = stat(it.word); return !s || s.seen===0; };
function updateDeckInfo(){
  const quiz = isQuizList();
  $("optMode").hidden = quiz; $("optShuffle").parentElement.hidden = quiz;
  $("start").textContent = quiz ? "Start quiz" : "Start drill";
  if(quiz){
    const n = quizPool().length, what = isTranslatePractice() ? "sentence" : "word";
    $("deckInfo").textContent = !n ? `No ${what}s in the sections picked.`
      : `${Math.min(QUIZ_SIZE, n)}-${what} quiz · random ${what}s from the ${n} in the sections picked. Only clean answers score.`;
    $("start").disabled = !n || (isListenPractice() && !window.speechSynthesis); return;
  }
  if(isTranslatePractice()){
    const n = translateItems().length, fromBank = curList && curList.parts || curList && typeof SENTENCES!=="undefined" && /\bL(\d+)/i.test(curList.name) && SENTENCES["L"+curList.name.match(/\bL(\d+)/i)[1]];
    $("deckInfo").textContent = !curList ? "No vocab list found." : !sentencesFor(curList).length ? "No sentences for this list yet." : `${n} sentence${n===1?"":"s"} in this drill` + (fromBank ? "" : " (from the list's example phrases)");
    $("start").disabled = n===0; return;
  }
  const items = selectedItems(), mode = $("optMode").value, nNew = items.filter(isNew).length;
  const n = mode==="learn" ? nNew : items.length;
  let msg = "No vocab list found.";
  if(curList && mode==="sets"){
    const w = setsWords(items).length, k = setsCount(w);
    msg = `${w} word${w===1?"":"s"} in ${k} set${k===1?"":"s"} of about ${Math.ceil(w/Math.max(k,1))}. Each set repeats until you get every word clean ${SET_NEED} times in a row (that masters it)`
        + (isListenPractice() ? "" : "; new words start with a short lesson")
        + (k > REVIEW_EVERY ? `. Every ${REVIEW_EVERY} sets, a quick review checks words from earlier sets.` : ".");
  } else if(curList){
    msg = (mode==="learn" ? `${nNew} word${nNew===1?"":"s"} not practiced yet` : `${n} word${n===1?"":"s"} in this drill` + (nNew ? ` · ${nNew} not practiced yet` : ""))
        + (isListenPractice() ? "" : " · press Learn on any word you don't know yet");
    if(isListenPractice() && !window.speechSynthesis) msg = "This browser can't play speech, so Listen mode won't work here.";
  }
  $("deckInfo").textContent = msg;
  $("start").disabled = n===0 || (isListenPractice() && !window.speechSynthesis);
}
const PRACTICE_NAME = { translate:"Translate", pinyin:"Pinyin", listen:"Listen", write:"Writing" };
/* Final Review: past quizzes (newest first) instead of the word grid. */
function renderQuizHistory(P){
  const qs = (profile.quizzes || []).slice().reverse();
  const full = qs.filter(q => !q.retake && q.n >= q.size), last10 = full.slice(0, 10);          // retakes and unfinished quizzes don't count
  const lookup = new Map([...sentencesFor(curList), ...curList.items].map(i => [i.word, i]));
  const avg = last10.length ? Math.round(last10.reduce((a, q) => a + quizPct(q), 0) / last10.length) : 0;
  const best = full.length ? Math.max(...full.map(quizPct)) : 0;
  const rows = qs.map(q => {
    const when = new Date(q.ts).toLocaleString([], { month:"short", day:"numeric", hour:"numeric", minute:"2-digit" });
    const tag = [PRACTICE_NAME[q.type] || q.type, q.retake ? "retake" : "", q.n < q.size ? `ended at ${q.n}/${q.size}` : ""].filter(Boolean).join(" · ");
    const pct = quizPct(q), cls = pct>=90 ? "ok" : pct>=70 ? "warn" : "bad";
    const chips = q.missed.map(([w, r]) => { const it = lookup.get(w);
      return `<span class="w ${r===1?"h":"f"}" title="${esc(it ? [it.pinyin, it.english].filter(Boolean).join(" — ") : "")}">${esc([...w].length>9 ? [...w].slice(0,8).join("")+"…" : w)}</span>`; }).join("");
    const detail = q.missed.map(([w, r]) => { const it = lookup.get(w);
      return `<li class="${r===1?"y":""}"><span class="han">${esc(w)}</span> ${it && it.pinyin ? `<span class="py">${esc(it.pinyin)}</span>` : ""} ${esc(it ? it.english||"" : "")}</li>`; }).join("");
    return `<details class="quiz"><summary><div class="qhead"><span class="qwhen">${esc(when)} <span class="note">${esc(tag)}</span></span><span class="qscore ${cls}">${q.score}/${q.n} · ${pct}%</span></div>
      ${q.missed.length ? `<div class="words">${chips}</div>` : `<div class="note" style="margin-top:4px">All clean.</div>`}</summary>
      ${q.missed.length ? `<ul class="qmiss">${detail}</ul>` : ""}</details>`;
  }).join("");
  P.innerHTML = `<h2 class="sec">Past quizzes — ${esc(curList.name)}</h2>
    ${qs.length ? `<div class="stats"><div><b>${full.length ? avg+"%" : "–"}</b>average${full.length ? ` (last ${last10.length})` : ""}</div><div><b>${full.length ? best+"%" : "–"}</b>best</div><div><b>${full.length}</b>full quiz${full.length===1?"":"zes"}</div></div>
      <div class="legend"><span>Tap a quiz to see the meanings of the words you missed. Retakes and unfinished quizzes aren't in the average.</span><span>■ red: missed</span><span>■ yellow: right with help</span></div>
      <div class="quizzes">${rows}</div>`
    : `<div class="sub">No quizzes yet. Each quiz is ${QUIZ_SIZE} random words from the whole bank; your scores and missed words will show here.</div>`}`;
}
function renderProgress(){
  const P = $("progressPanel");
  if(!curList){ P.innerHTML = `<h2 class="sec">Progress</h2><div class="sub">No list yet.</div>`; return; }
  if(isQuizList()) return renderQuizHistory(P);
  const uniq = drillWords();                                          // only what the sections and Words option pick
  let mastered=0, practiced=0, att=0, clean=0;
  uniq.forEach(i => { const s = stat(i.word); if(s){ practiced++; att += s.seen; clean += s.clean; if(masteredStat(s)) mastered++; } });
  const acc = att ? Math.round(clean/att*100) : 0;
  const chips = uniq.map(i => {
    const s = stat(i.word); let c = "";
    if(s) c = masteredStat(s) ? "m" : (s.last==="failed" ? "f" : s.last==="hinted" ? "h" : "");
    const what = i.pinyin!==undefined ? `${i.pinyin} — ${i.english}` : i.english;
    const tip = !s ? `${what} · not practiced` : `${what} · ${s.clean}/${s.seen} clean · ` + (masteredStat(s)
      ? `mastered${s.last && s.last!=="clean" ? ` · last time ${s.last==="failed" ? "missed" : "used hints"}` : ""}`
      : `${s.streak} clean in a row (${MASTER_STREAK} = mastered)`);
    const label = [...i.word].length>9 ? [...i.word].slice(0,8).join("")+"…" : i.word;
    return `<span class="w ${c}" title="${esc(tip)}">${esc(label)}</span>`;
  }).join("");
  const recent = (profile.sessions||[]).slice(-3).reverse().map(s =>
    `<div class="note">${new Date(s.ts).toLocaleDateString()} · ${esc(s.list)}${s.type && s.type!=="write" ? ` (${s.type})` : ""}: ${s.clean} clean, ${s.hinted} with hints, ${s.failed} missed</div>`).join("");
  P.innerHTML = `<h2 class="sec">Progress — ${esc(curList.name)} · ${({ translate:"translation", pinyin:"pinyin &amp; tones", listen:"listening", write:"writing" })[profile.settings.practice] || "writing"}</h2>
    <div class="stats"><div><b>${mastered}/${uniq.length}</b>mastered</div><div><b>${practiced}/${uniq.length}</b>practiced</div><div><b>${att?acc+"%":"–"}</b>clean on first go</div></div>
    <div class="words">${chips || `<span class="sub">No ${isTranslatePractice() ? "sentences" : "words"} match these choices.</span>`}</div>
    <div class="legend"><span>■ green: mastered (${MASTER_STREAK} clean in a row; stays mastered)</span><span>■ yellow: last time used hints</span><span>■ red: last time missed</span><span>□ not practiced / in progress</span></div>
    <div style="margin-top:10px">${recent}</div>`;
}
