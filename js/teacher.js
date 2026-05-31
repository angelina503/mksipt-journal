/** ЭЖ МКСиПТ | Преподавательский функционал */
function loadTeacherDashboard() {
    const statsGrid=document.getElementById('dashboard-stats');
    if(!statsGrid||currentUser?.role!=='teacher') return;
    const tg=(currentUser.teachingGroups||[]).length, cg=(currentUser.classGroups||[]).length;
    statsGrid.innerHTML=`<div class="stat-card"><div class="stat-number">${tg}</div><small>👨‍🏫 Преподаваемых групп</small></div><div class="stat-card"><div class="stat-number">${cg}</div><small>📋 Классное руководство</small></div><div class="stat-card"><div class="stat-number">—</div><small>📝 Заполнено журналов сегодня</small></div>`;
}

window.loadSchedule = async function() {
    const tbody=document.getElementById('schedule-body'); if(!tbody) return; tbody.innerHTML='<tr><td colspan="7">Загрузка...</td></tr>';
    try { let data=await window.apiFetch('/schedule'); window.cachedSchedule=data; if(currentUser?.role==='student'&&currentUser?.group) data=data.filter(s=>s.group===currentUser.group); renderScheduleView(currentUser?.role==='teacher'?'my':'all', null, data); } catch(e) { tbody.innerHTML='<tr><td colspan="7" style="color:red">Ошибка</td></tr>'; }
};
function renderScheduleView(viewType, group, data) {
    const tbody=document.getElementById('schedule-body'); if(!tbody) return; if(!data?.length) data=[];
    const container=document.getElementById('schedule-filters');
    if(container&&currentUser?.role==='teacher') {
        const classBtns=(currentUser.classGroups||[]).map(gid=>{const grp=(window.cachedGroups||[]).find(g=>g.id==gid); const n=grp?grp.name:`Группа ${gid}`; return `<button class="schedule-group-btn ${viewType==='group'&&group===n?'btn-primary':'btn-outline'}" data-group="${n}">📋 ${n}</button>`;}).join('');
        container.innerHTML=`<button class="${viewType==='all'?'btn-primary':'btn-outline'}" data-view="all">Все</button><button class="${viewType==='my'?'btn-primary':'btn-outline'}" data-view="my">Мое</button>${classBtns}`;
        setTimeout(()=>{container.querySelectorAll('[data-view]').forEach(b=>b.onclick=()=>renderScheduleView(b.dataset.view,null,window.cachedSchedule||[])); container.querySelectorAll('.schedule-group-btn').forEach(b=>b.onclick=()=>renderScheduleView('group',b.dataset.group,window.cachedSchedule||[]));},0);
    }
    let f=data; if(viewType==='my'&&currentUser?.fio) f=data.filter(d=>d.teacher?.trim()===currentUser.fio?.trim()); else if(viewType==='group'&&group) f=data.filter(d=>d.group?.trim().toLowerCase()===group.toLowerCase());
    tbody.innerHTML=f.length?f.sort((a,b)=>new Date(a.date)-new Date(b.date)||parseInt(a.lesson)-parseInt(b.lesson)).map(i=>`<tr><td><b>${CONFIG.WEEKDAYS[new Date(i.date).getDay()-1]||'Вс'}</b></td><td>${i.lesson}</td><td>${CONFIG.LESSON_TIMES[i.lesson]||''}</td><td>${i.subject||'-'}</td><td>${i.group||'-'}</td><td>${i.room||'-'}</td><td>${i.teacher||'-'}</td></tr>`).join(''):'<tr><td colspan="7">Нет занятий</td></tr>';
}

async function loadJournal() {
    await initJournalFilters();
    const gId=document.getElementById('journal-group').value, subj=document.getElementById('journal-subject').value, date=document.getElementById('journal-date').value, topic=document.getElementById('journal-topic').value?.trim()||'', tbody=document.getElementById('journal-body');
    if(!gId||gId==='Группа'||!subj||subj==='Предмет'||!date) return tbody.innerHTML='<tr><td colspan="4">Выберите параметры</td></tr>';
    tbody.innerHTML='<tr><td colspan="4">Загрузка...</td></tr>';
    try {
        const params=new URLSearchParams({group_id:gId, subject:subj, date}); if(topic) params.append('topic',topic);
        const [students, entries]=await Promise.all([window.apiFetch(`/journal/students/${gId}`), window.apiFetch(`/journal?${params.toString()}`)]);
        const map={}; entries.forEach(e=>{if(e?.student_id) map[e.student_id]=e;});
        const tInput=document.getElementById('journal-topic'); if(tInput&&entries.length&&entries[0]?.topic) tInput.value=entries[0].topic;
        if(!students?.length) return tbody.innerHTML='<tr><td colspan="4">Нет студентов</td></tr>';
        tbody.innerHTML=students.map(s=>`<tr id="row-${s.id}"><td>${s.fio||''}</td><td><select id="att-${s.id}" onchange="window.markRowChanged(${s.id})"><option value="present" ${map[s.id]?.attendance==='present'?'selected':''}>✅ Присутствует</option><option value="late" ${map[s.id]?.attendance==='late'?'selected':''}>⏰ Опоздание</option><option value="absent" ${map[s.id]?.attendance==='absent'?'selected':''}>❌ Отсутствует</option><option value="sick" ${map[s.id]?.attendance==='sick'?'selected':''}>🤒 По болезни</option></select></td><td><input type="text" id="grade-${s.id}" value="${map[s.id]?.grade||''}" oninput="window.markRowChanged(${s.id})"></td><td><span id="status-${s.id}" style="color:#888">—</span></td></tr>`).join('');
    } catch(e) { tbody.innerHTML=`<tr><td colspan="4" style="color:red">${e.message}</td></tr>`; }
}
async function initJournalFilters() {
    const gs=document.getElementById('journal-group'), ss=document.getElementById('journal-subject');
    if(!gs||!ss) return; if(ss.options.length<=1) ss.innerHTML='<option disabled selected>Предмет</option>'+CONFIG.SUBJECTS.map(s=>`<option value="${s}">${s}</option>`).join('');
    if(gs.options.length<=1) { try{ if(!window.cachedGroups?.length) window.cachedGroups=await window.apiFetch('/groups'); let g=window.cachedGroups; if(currentUser?.role==='teacher') g=g.filter(x=>[...currentUser.teachingGroups,...currentUser.classGroups].includes(x.id)); gs.innerHTML='<option disabled selected>Группа</option>'+g.filter(x=>x?.name).map(x=>`<option value="${x.id}">${x.name}</option>`).join(''); }catch{gs.innerHTML='<option>Ошибка</option>';}}
    const loadTopics=async()=>{const t=document.getElementById('journal-topic-select'); if(!t)return; const gid=gs.value,sub=ss.value; if(!gid||gid==='Группа'||!sub||sub==='Предмет') return t.innerHTML='<option>-- Выберите --</option>'; t.innerHTML='<option>Загрузка...</option>'; try{const top=await window.apiFetch(`/curriculum/topics?group_id=${gid}&subject=${encodeURIComponent(sub)}`); t.innerHTML=!top?.length?'<option>Нет тем</option>':'<option>-- Выберите тему --</option>'+top.map(t=>`<option value="${t.topic}">${t.week_num} нед. | ${t.topic}</option>`).join('');}catch{t.innerHTML='<option>Ошибка</option>';}};
    gs.onchange=loadTopics; ss.onchange=loadTopics;
}
window.markRowChanged = function(sid) { const r=document.getElementById(`row-${sid}`), st=document.getElementById(`status-${sid}`); if(r&&st){r.style.background='#fff9e6';st.innerHTML='🔄 изменено';st.style.color='#d69e2e';} };
window.saveAllJournalEntries = async function() {
    const topic=document.getElementById('journal-topic')?.value?.trim()||'', lesson=parseInt(document.getElementById('journal-lesson')?.value)||1, gId=document.getElementById('journal-group')?.value, subj=document.getElementById('journal-subject')?.value, date=document.getElementById('journal-date')?.value;
    if(!topic) return window.showToast('⚠️ Введите тему','warning'); if(!gId||gId==='Группа') return window.showToast('⚠️ Выберите группу','warning'); if(!subj||subj==='Предмет') return window.showToast('⚠️ Выберите предмет','warning');
    const rows=document.querySelectorAll('#journal-body tr[id^="row-"]'); if(!rows.length) return window.showToast('⚠️ Сначала загрузите','warning');
    window.showToast('⏳ Сохранение...','info'); let saved=0, errors=0;
    await Promise.all(Array.from(rows).map(async row=>{const sid=parseInt(row.id.replace('row-','')), att=document.getElementById(`att-${sid}`)?.value||'present', grade=document.getElementById(`grade-${sid}`)?.value?.trim()||'', st=document.getElementById(`status-${sid}`); try{await window.apiFetch('/journal',{method:'POST',body:JSON.stringify({date,lesson_num:lesson,topic,group_id:gId,subject,student_id:sid,attendance:att,grade})}); if(st){st.innerHTML='✅';st.style.color='green';} row.style.background=''; saved++;}catch{if(st){st.innerHTML='❌';st.style.color='red';} errors++;}}));
    window.showToast(errors===0?`✅ Все ${saved} сохранены`:`✅ ${saved} | ❌ ${errors}`, errors?'warning':'success'); setTimeout(()=>loadJournal(),800);
};
window.exportToExcel = function(tableId, filename) {
    const table=document.getElementById(tableId); if(!table) return window.showToast('⚠️ Таблица не найдена','warning');
    try { const exp=table.cloneNode(true); exp.querySelectorAll('select[id^="att-"]').forEach(s=>{const st={present:'Присутствует',late:'Опоздание',absent:'Отсутствует',sick:'По болезни'}[s.value]||s.value; s.closest('td').innerHTML=`<strong>${st}</strong>`;}); exp.querySelectorAll('input[id^="grade-"]').forEach(i=>{if(i.value) i.closest('td').innerHTML=`<strong style="color:${parseInt(i.value)>=4?'green':'black'}">${i.value}</strong>`;else i.closest('td').innerHTML='-';}); const wb=XLSX.utils.table_to_book(exp,{sheet:"Журнал"}); XLSX.writeFile(wb,`Журнал_${filename}_${new Date().toLocaleDateString('ru-RU')}.xlsx`); window.showToast('📥 Экспортирован','success'); } catch(e) { window.showToast('Ошибка: '+e.message,'error'); }
};

window.loadGroupRating = function() {
    const gs=document.getElementById('gr-group-select'), ps=document.getElementById('gr-period'), ms=document.getElementById('gr-month'); if(!gs||!ps) return;
    if(gs.options.length<=1) { let av=[]; if(currentUser?.role==='teacher') av=(currentUser.classGroups||[]).filter(gid=>{const g=window.cachedGroups?.find(x=>x.id==gid); return g&&(g.course===1||g.course===2);}); else if(window.cachedGroups?.length) av=window.cachedGroups.filter(g=>g.course===1||g.course===2).map(g=>g.id); gs.innerHTML='<option value="">Выберите группу</option>'+av.map(gid=>{const g=window.cachedGroups?.find(x=>x.id==gid); return `<option value="${g?.name||''}">${g?.name||`Группа ${gid}`}</option>`;}).join(''); }
    if(ps.options.length<=1) ps.innerHTML='<option value="month">📅 Месяц</option><option value="semester">📚 Семестр</option><option value="year">📆 Год</option>';
    const upd=period=>{ let h=''; if(period==='month') h=['Январь','Февраль','Март','Апрель','Май','Июнь','Июль','Август','Сентябрь','Октябрь','Ноябрь','Декабрь'].map((m,i)=>`<option value="${i+1}" ${i===new Date().getMonth()?'selected':''}>${m}</option>`).join(''); else if(period==='semester') h='<option value="1">1 (осень)</option><option value="2">2 (весна)</option>'; else h=`<option value="${new Date().getFullYear()}">${new Date().getFullYear()}</option>`; ms.innerHTML=h; };
    upd(ps.value); ps.onchange=()=>{upd(ps.value); if(gs.value) loadGroupRatingData();}; gs.onchange=()=>{ if(gs.value) loadGroupRatingData(); }; ms.onchange=()=>{ if(gs.value) loadGroupRatingData(); };
    if(gs.value) loadGroupRatingData();
};
window.loadGroupRatingData = function() {
    const group=document.getElementById('gr-group-select')?.value, period=document.getElementById('gr-period')?.value||'month', pv=document.getElementById('gr-month')?.value, tb=document.getElementById('group-rating-body'), ss=document.getElementById('gr-student-select');
    if(!group) { if(tb) tb.innerHTML='<tr><td colspan="6">Выберите группу</td></tr>'; return; } if(!tb) return; tb.innerHTML='<tr><td colspan="6">Загрузка...</td></tr>';
    if(ss) { const users=window.cachedUsers?.length?window.cachedUsers:getDB('users'); ss.innerHTML='<option value="">Выберите студента</option>'+users.filter(u=>u.role==='student'&&(u.group===group||(u.group_id&&window.cachedGroups?.find(g=>g.name===group)?.id==u.group_id))).sort((a,b)=>(a.fio||'').localeCompare(b.fio||'')).map(s=>`<option value="${s.id}">${s.fio}</option>`).join(''); }
    const key=`${group}_${period}_${pv}`, db=getObj('groupRating')[key]||{}, users=window.cachedUsers?.length?window.cachedUsers:getDB('users');
    const students=users.filter(u=>u.role==='student'&&(u.group===group||(u.group_id&&window.cachedGroups?.find(g=>g.name===group)?.id==u.group_id))).sort((a,b)=>(db[b.id]?.total??50)-(db[a.id]?.total??50));
    if(!students.length) return tb.innerHTML='<tr><td colspan="6">Нет студентов</td></tr>';
    tb.innerHTML=students.map((s,i)=>{const r=db[s.id]||{base:50,bonus:0,penalty:0,total:50}; return `<tr><td style="font-size:1.2rem">${i===0?'🥇':i===1?'🥈':i===2?'🥉':`<span style="color:#666">${i+1}</span>`}</td><td><b>${s.fio||'-'}</b></td><td>${r.base}</td><td style="color:#27ae60;font-weight:bold">+${r.bonus}</td><td style="color:#e74c3c;font-weight:bold">−${r.penalty}</td><td style="font-weight:bold">${r.total}</td></tr>`;}).join('');
};
window.addGroupRatingEvent = function() {
    const group=document.getElementById('gr-group-select')?.value, period=document.getElementById('gr-period')?.value||'month', pv=document.getElementById('gr-month')?.value, sid=document.getElementById('gr-student-select')?.value, pts=parseInt(document.getElementById('gr-event-type')?.value);
    if(!group||!sid) return window.showToast('⚠️ Выберите группу и студента','warning');
    const key=`${group}_${period}_${pv}`, db=getObj('groupRating'); if(!db[key]) db[key]={}; if(!db[key][sid]) db[key][sid]={base:50,bonus:0,penalty:0,total:50};
    if(pts>0) db[key][sid].bonus+=pts; else db[key][sid].penalty+=Math.abs(pts);
    db[key][sid].total=db[key][sid].base+db[key][sid].bonus-db[key][sid].penalty; setObj('groupRating',db); window.showToast('✅ Обновлено','success'); loadGroupRatingData();
};

async function loadCurriculum() {
    const tbody=document.getElementById('curr-body'); if(!tbody) return; tbody.innerHTML='<tr><td colspan="6">Загрузка...</td></tr>';
    try {
        let rows=await window.apiFetch('/teacher/curriculum'); const gs=document.getElementById('curr-group'), ss=document.getElementById('curr-subject');
        if(gs&&gs.options.length<=1) gs.innerHTML='<option value="">Все группы</option>'+(window.cachedGroups?.length?window.cachedGroups:await window.apiFetch('/groups')).map(g=>`<option value="${g.name}">${g.name}</option>`).join('');
        if(ss&&ss.options.length<=1) ss.innerHTML='<option value="">Все предметы</option>'+CONFIG.SUBJECTS.map(s=>`<option value="${s}">${s}</option>`).join('');
        const sg=gs?.value?.trim()||'', ss2=ss?.value?.trim()||'';
        if(sg) rows=rows.filter(r=>r.group_name?.trim()===sg); if(ss2) rows=rows.filter(r=>r.subject?.trim()===ss2);
        tbody.innerHTML=rows.length?rows.map(r=>`<tr><td>${r.week_num}</td><td><b>${r.subject}</b> <small>(${r.group_name})</small></td><td>${r.topic}</td><td>${r.hours}ч</td><td>${r.final_grade||'—'}</td><td>${currentUser.role==='methodist'?'<button class="btn-small btn-outline">✏️</button>':''}</td></tr>`).join(''):'<tr><td colspan="6">Нет данных</td></tr>';
    } catch(e) { tbody.innerHTML='<tr><td colspan="6">Ошибка</td></tr>'; }
}
window.initCurriculumFilters = function() { const gs=document.getElementById('curr-group'), ss=document.getElementById('curr-subject'); if(gs) gs.onchange=loadCurriculum; if(ss) ss.onchange=loadCurriculum; };

async function loadAcademicPlan() { const tbody=document.getElementById('plan-body'); if(!tbody) return; try{const r=await window.apiFetch('/academic-plans'); tbody.innerHTML=r.length?r.map(x=>`<tr><td>${new Date(x.created_at).toLocaleDateString()}</td><td>${x.title}</td><td><button class="btn-small btn-outline" onclick="window.downloadAcademicPlan(${x.id})">📥</button></td></tr>`).join(''):'<tr><td colspan="3">Нет документов</td></tr>';}catch{tbody.innerHTML='<tr><td colspan="3">Нет документов</td></tr>';} }
window.uploadAcademicPlan = function() { if(currentUser?.role!=='methodist') return window.showToast('⚠️ Только методисту','warning'); let i=document.getElementById('plan-file-input'); if(!i){i=document.createElement('input');i.type='file';i.id='plan-file-input';i.accept='.pdf,.doc,.docx';i.style.display='none';document.body.appendChild(i);i.onchange=async e=>{const f=e.target.files[0]; if(!f)return; if(f.size>10485760) return window.showToast('⚠️ >10МБ','warning'); const t=prompt('Название:',f.name); if(!t?.trim()) return; window.showToast('Загрузка...','info'); const r=new FileReader(); r.onload=async()=>{try{await window.apiFetch('/academic-plans',{method:'POST',body:JSON.stringify({title:t.trim(),file_data:r.result})}); window.showToast('✅ Загружен','success'); loadAcademicPlan();}catch(er){window.showToast(er.message,'error');}}; r.readAsDataURL(f);}; } i.click(); };
window.downloadAcademicPlan = async function(id) { try{const {file_data, title}=await window.apiFetch(`/academic-plans/${id}/file`); if(!file_data) return window.showToast('⚠️ Файл не найден','warning'); const a=document.createElement('a'); a.href=file_data.startsWith('data:')?file_data:`data:application/octet-stream;base64,${file_data}`; a.download=title||'учебный_план'; document.body.appendChild(a); a.click(); document.body.removeChild(a); }catch(e){window.showToast('Ошибка: '+e.message,'error');}};