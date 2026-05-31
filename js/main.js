/** ЭЖ МКСиПТ | Точка входа */
function initDefaults() {
    if(!localStorage.getItem(CONFIG.KEYS.groups)) setDB('groups', CONFIG.GROUPS.map(g=>({name:g.trim(), specialty:CONFIG.SPECIALTIES[g.trim().match(/[А-Я]{2,4}/)?.[0]]||'', course:parseInt(g[0])||1, createdAt:new Date().toISOString()})));
    if(!localStorage.getItem(CONFIG.KEYS.settings)) setObj('settings', {sessionTimeout:30});
}

async function populateSelects() {
    const sg=document.getElementById('reg-group'); if(!sg) return;
    try { const g=await window.apiFetch('/groups'); window.cachedGroups=g; sg.innerHTML='<option disabled selected>-- Группа --</option>'+g.map(x=>`<option value="${x.name}">${x.name}</option>`).join(''); window.refreshProfileGroupNames(); }
    catch { sg.innerHTML='<option disabled selected>-- Группа --</option>'+(getDB('groups')?.map(x=>`<option value="${x.name}">${x.name}</option>`).join('')||''); }
}

function loadDashboard() {
    const now=new Date(), h=now.getHours(), gr=h<12?'Доброе утро':h<18?'Добрый день':'Добрый вечер', name=currentUser?.fio?.split(' ')[0]||'Гость';
    document.getElementById('dashboard-greeting').textContent=`${gr}, ${name}!`;
    document.getElementById('dashboard-subtitle').textContent=`Роль: ${CONFIG.ROLES[currentUser?.role]?.[0]||'Пользователь'} • ${now.toLocaleDateString('ru-RU',{day:'numeric',month:'long'})}`;
    if(currentUser?.role==='student') loadStudentDashboard(); 
    else if(currentUser?.role==='teacher') loadTeacherDashboard();
    else { const all=window.cachedUsers?.length?window.cachedUsers:[], sg=document.getElementById('dashboard-stats'); if(sg) sg.innerHTML=`<div class="stat-card"><div class="stat-number">${window.cachedGroups?.length||0}</div><small>📂 Групп</small></div><div class="stat-card"><div class="stat-number">${all.filter(u=>u.role==='student').length||0}</div><small>🎓 Студентов</small></div><div class="stat-card"><div class="stat-number">${all.filter(u=>u.role==='teacher').length||0}</div><small>👨‍🏫 Преподавателей</small></div>`; }
    
    const sb=document.getElementById('schedule-today-body'); if(sb) sb.innerHTML='<div style="text-align:center;padding:20px">Загрузка...</div>';
    const al=document.getElementById('quick-actions-list'); if(al) {
        let h=''; const r=currentUser?.role;
        if(r==='student') h='<button class="btn-outline btn-small" onclick="switchTab(\'grades\')" style="width:100%;margin:5px 0">📝 Оценки</button><button class="btn-outline btn-small" onclick="switchTab(\'attendance\')" style="width:100%;margin:5px 0">📊 Явка</button><button class="btn-outline btn-small" onclick="switchTab(\'rating\')" style="width:100%;margin:5px 0">🏆 Рейтинг</button>';
        else if(r==='teacher') h='<button class="btn-primary btn-small" onclick="switchTab(\'journal\')" style="width:100%;margin:5px 0">📖 Журнал</button><button class="btn-outline btn-small" onclick="switchTab(\'schedule\')" style="width:100%;margin:5px 0">📅 Расписание</button>';
        else if(r==='admin'||r==='methodist') h='<button class="btn-primary btn-small" onclick="switchTab(\'groups\')" style="width:100%;margin:5px 0">👥 Группы</button><button class="btn-outline btn-small" onclick="switchTab(\'staff\')" style="width:100%;margin:5px 0">👨‍💼 Сотрудники</button>';
        al.innerHTML=h;
    }
    const ad=document.getElementById('dashboard-alerts');
    if(ad) { const alerts=[]; if(currentUser?.role==='teacher') alerts.push('⚠️ Заполните журнал'); if(currentUser?.role==='student') alerts.push(`📅 До конца семестра: ${Math.ceil((new Date('2026-06-30')-now)/86400000)} дн.`); if(currentUser?.role==='admin') alerts.push('🔧 Обновление: 25.05'); ad.innerHTML=alerts.length?alerts.map(a=>`<div style="padding:10px;background:#fff3e0;border-left:4px solid #f39c12;margin:5px 0;border-radius:4px">${a}</div>`).join(''):'<p style="color:#888;text-align:center">Нет уведомлений ✅</p>'; }
    if(sb) window.apiFetch('/schedule').then(d=>{const today=now.toISOString().split('T')[0]; const t=d.filter(x=>x.date?.startsWith(today)); if(!t.length) sb.innerHTML='<p>На сегодня нет</p>'; else sb.innerHTML=`<table class="data-table"><thead><tr><th>Время</th><th>Дисциплина</th><th>${currentUser.role==='student'?'Ауд.':'Группа'}</th></tr></thead><tbody>${t.map(l=>`<tr><td>${CONFIG.LESSON_TIMES[l.lesson]||l.lesson}</td><td>${l.subject}</td><td>${currentUser.role==='student'?(l.room||'-'):l.group}</td></tr>`).join('')}</tbody></table>`;}).catch(()=>sb.innerHTML='<p style="color:red">Ошибка расписания</p>');
}

document.addEventListener('DOMContentLoaded', () => {
    initDefaults();
    initAuthForms();
    checkExistingSession();
    window.loadTheme();
    populateSelects();
});