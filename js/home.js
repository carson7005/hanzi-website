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
/* The words a drill would use right now: selected sections, then the Words option. */
function drillWords(){
  if(isTranslatePractice()) return translateItems();
  const items = selectedItems(), mode = $("optMode").value;
  return mode==="learn" ? items.filter(isNew) : mode==="sets" ? setsWords(items) : items;
}
const isNew = it => { const s = stat(it.word); return !s || s.seen===0; };
function updateDeckInfo(){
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
function renderProgress(){
  const P = $("progressPanel");
  if(!curList){ P.innerHTML = `<h2 class="sec">Progress</h2><div class="sub">No list yet.</div>`; return; }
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
