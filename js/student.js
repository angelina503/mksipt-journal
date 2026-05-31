/** ЭЖ МКСиПТ | Студенческий функционал */
function loadStudentDashboard() {
    const statsGrid=document.getElementById('dashboard-stats');
    if(!statsGrid||currentUser?.role!=='student') return;
    const now=new Date();
    statsGrid.innerHTML=`<div class="stat-card"><div class="stat-number">${currentUser.group||'—'}</div><small>📚 Моя группа (${currentUser.course||1} курс)</small></div><div class="stat-card"><div class="stat-number">${CONFIG.WEEKDAYS[now.getDay()===0?6:now.getDay()-1]||'Вс'}</div><small>📅 День недели</small></div><div class="stat-card"><div class="stat-number">—</div><small>📊 Средний балл</small></div>`;
}

window.loadSessionData = function() {
    if(!currentUser||currentUser.role!=='student') return;
    const c=document.getElementById('session-container'), course=currentUser.course||1, s1=(course-1)*2+1, s2=s1+1;
    c.innerHTML=`<div class="admin-filters"><button id="btn-sem-${s1}" class="btn-primary sem-tab" onclick="renderSession(${s1})">${s1}-й семестр</button><button id="btn-sem-${s2}" class="btn-outline sem-tab" onclick="renderSession(${s2})">${s2}-й семестр</button></div><div id="session-table"></div>`;
    renderSession(s1);
};

window.renderSession = function(sem) {
    document.querySelectorAll('.sem-tab').forEach(b=>{b.classList.remove('btn-primary');b.classList.add('btn-outline');});
    document.getElementById(`btn-sem-${sem}`)?.classList.remove('btn-outline');document.getElementById(`btn-sem-${sem}`)?.classList.add('btn-primary');
    let data=getObj(CONFIG.KEYS.sessions)[`${currentUser.group}_sem${sem}`];
    if(!data) data=[{subject:'Иностранный язык',type:'Зачет',grade:'Зачтено'},{subject:'Физическая культура',type:'Зачет',grade:'Зачтено'},sem%2===0?{subject:'Базы данных',type:'Экзамен',grade:'4'}:{subject:'Основы алгоритмизации',type:'Экзамен',grade:'5'}];
    document.getElementById('session-table').innerHTML=`<table class="data-table"><thead><tr><th>Дисциплина</th><th>Вид</th><th>Оценка</th></tr></thead><tbody>${data.map(d=>`<tr><td>${d.subject}</td><td>${d.type}</td><td style="color:${['5','4','Отл','Хор','Зачтено'].includes(d.grade)?'green':['2','Неуд'].includes(d.grade)?'red':'black'};font-weight:bold">${d.grade}</td></tr>`).join('')}</tbody></table>`;
};

window.filterAttendance = async function() {
    const t=document.getElementById('attendance-body'), s=document.getElementById('att-subject-filter');
    if(!t) return; const p=document.getElementById('att-period').value, sub=s?.value||'all';
    if(s && s.options.length<=1) s.innerHTML='<option value="all">Все предметы</option>'+CONFIG.SUBJECTS.map(x=>`<option value="${x}">${x}</option>`).join('');
    t.innerHTML='<tr><td colspan="4">Загрузка...</td></tr>';
    try {
        const rows=await window.apiFetch('/student/attendance');
        const f=rows.filter(x=>x.group===currentUser.group && (sub==='all'||x.subject===sub)).filter(x=>window.isDateInPeriod(x.date,p)).sort((a,b)=>new Date(b.date)-new Date(a.date));
        if(!f.length) return t.innerHTML='<tr><td colspan="4">Нет данных</td></tr>';
        const stMap={present:'<span class="badge" style="background:#e8f5e9;color:green">Присутствует</span>',late:'<span class="badge" style="background:#fff3e0;color:orange">Опоздание</span>',absent:'<span class="badge" style="background:#ffebee;color:red">Отсутствует</span>',sick:'<span class="badge" style="background:#e3f2fd;color:#1976d2">По болезни</span>'};
        t.innerHTML=f.map(x=>`<tr><td>${new Date(x.date).toLocaleDateString('ru-RU')}</td><td>${x.subject}</td><td>${x.lesson} п.</td><td>${stMap[x.status]||x.status}</td></tr>`).join('');
    } catch(e) { t.innerHTML='<tr><td colspan="4">Ошибка</td></tr>'; }
};

window.loadGrades = async function() {
    const t=document.getElementById('grades-body'), s=document.getElementById('grade-subject-filter');
    if(!t) return; if(s && s.options.length<=1) s.innerHTML='<option value="all">Все предметы</option>'+CONFIG.SUBJECTS.map(x=>`<option value="${x}">${x}</option>`).join('');
    const p=document.getElementById('grade-period')?.value||'all', sub=s?.value||'all';
    t.innerHTML='<tr><td colspan="4">Загрузка...</td></tr>';
    try {
        const rows=await window.apiFetch('/student/grades');
        const f=rows.filter(x=>x.group===currentUser.group && (sub==='all'||x.subject===sub)).filter(x=>window.isDateInPeriod(x.date,p)).sort((a,b)=>new Date(b.date)-new Date(a.date));
        if(!f.length) return t.innerHTML='<tr><td colspan="4">Оценок нет</td></tr>';
        t.innerHTML=f.map(x=>`<tr><td>${new Date(x.date).toLocaleDateString('ru-RU')}</td><td>${x.subject}</td><td>${x.type||'Журнал'}</td><td style="font-weight:bold;color:${parseInt(x.grade)>=4?'green':parseInt(x.grade)<3?'red':'black'}">${x.grade}</td></tr>`).join('');
    } catch(e) { t.innerHTML='<tr><td colspan="4">Ошибка</td></tr>'; }
};

window.loadStudentRating = function() {
    if(!currentUser||currentUser.role!=='student'||(currentUser.course||1)>2) return;
    const tb=document.getElementById('rating-table-body'); if(!tb) return;
    let groupKey=currentUser.group;
    if(!groupKey && currentUser.group_id && window.cachedGroups?.length) { const grp=window.cachedGroups.find(g=>g.id==currentUser.group_id); if(grp) groupKey=grp.name; }
    const ratingKey=`${groupKey}_month`, db=getObj('rating'), users=window.cachedUsers?.length?window.cachedUsers:getDB('users');
    const students=users.filter(u=>u.role==='student' && (u.group===groupKey||(u.group_id && currentUser.group_id && u.group_id==currentUser.group_id))).sort((a,b)=>(a.fio||'').localeCompare(b.fio||''));
    if(!students.length) return tb.innerHTML='<tr><td colspan="6">В группе нет студентов</td></tr>';
    tb.innerHTML=students.map((s,i)=>{const r=db[ratingKey]?.[s.id]||{base:50,bonus:0,penalty:0,total:50}; return `<tr><td style="font-size:1.2rem">${i===0?'🥇':i===1?'🥈':i===2?'🥉':`<span style="color:#666">${i+1}</span>`}</td><td><b>${s.fio||'-'}</b></td><td>${r.base}</td><td style="color:#27ae60;font-weight:bold">+${r.bonus}</td><td style="color:#e74c3c;font-weight:bold">−${r.penalty}</td><td style="font-size:1.1rem;font-weight:bold">${r.total}</td></tr>`;}).join('');
};

async function loadCertificates() {
    const tbody=document.getElementById('cert-body'); if(!tbody) return;
    try { const rows=await window.apiFetch('/student/certificates'); tbody.innerHTML=rows.length?rows.map(r=>`<tr><td>${new Date(r.created_at).toLocaleDateString()}</td><td>${r.file_name}</td><td>${r.description||'-'}</td></tr>`).join(''):'<tr><td colspan="3">Нет справок</td></tr>'; }
    catch { const myCerts=(getObj(CONFIG.KEYS.certs)||[]).filter(c=>c.studentId===currentUser?.id); tbody.innerHTML=myCerts.length?myCerts.map(c=>`<tr><td>${new Date(c.date).toLocaleDateString()}</td><td>${c.fileName}</td><td>${c.desc}</td></tr>`).join(''):'<tr><td colspan="3">Нет справок</td></tr>'; }
}

window.uploadCertificate = function() {
    const f=document.getElementById('cert-file').files[0]; if(!f) return window.showToast('⚠️ Выберите файл','warning');
    const reader=new FileReader();
    reader.onload=async()=>{ try{ await window.apiFetch('/student/certificates',{method:'POST',body:JSON.stringify({file_name:f.name,file_data:reader.result,description:document.getElementById('cert-desc').value})}); window.showToast('✅ Справка загружена','success'); loadCertificates(); } catch{ const c=getObj(CONFIG.KEYS.certs)||[]; c.push({studentId:currentUser?.id,fio:currentUser?.fio,group:currentUser?.group,fileName:f.name,desc:document.getElementById('cert-desc').value,date:new Date().toISOString()}); setObj(CONFIG.KEYS.certs,c); window.showToast('✅ Локально','success'); loadCertificates(); } };
    reader.readAsDataURL(f);
};