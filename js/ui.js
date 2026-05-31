/** ЭЖ МКСиПТ | UI, Вкладки, Модальные окна */
function setupRoleUI() {
    const role = currentUser?.role;
    if (!role) return;
    document.querySelectorAll('.nav-item').forEach(el => {
        const tabId = el.id.replace('nav-','');
        const allowed = CONFIG.ROLES[role]||[];
        el.classList.toggle('hidden', !allowed.includes(tabId));
    });
    if (role==='student' && (currentUser.course||1)>2) document.getElementById('nav-rating')?.classList.add('hidden');
    const assignBtn = document.getElementById('btn-assign-class-group');
    if(assignBtn) assignBtn.classList.toggle('hidden', currentUser.role!=='admin' && currentUser.role!=='sysadmin');
    const createBtn = document.getElementById('btn-create-group');
    if(createBtn) createBtn.classList.toggle('hidden', !['admin','sysadmin'].includes(currentUser.role));
    const allowed = CONFIG.ROLES[role]||[];
    const first = allowed.find(id=>document.getElementById(id)) || 'dashboard';
    window.switchTab(first);
}

window.switchTab = function(id) {
    document.querySelectorAll('.tab-content').forEach(e=>e.classList.add('hidden'));
    document.querySelectorAll('.nav-item').forEach(n=>n.classList.remove('active'));
    document.getElementById(id)?.classList.remove('hidden');
    document.querySelector(`.nav-item[onclick="switchTab('${id}')"]`)?.classList.add('active');
    const loaders = { dashboard:loadDashboard, schedule:loadSchedule, session:loadSessionData, attendance:filterAttendance, grades:loadGrades, certificates:()=>(currentUser?.role==='teacher'||currentUser?.role==='methodist'?loadStudentCertsForTeacher():loadCertificates()), rating:loadStudentRating, journal:loadJournal, 'group-rating':loadGroupRating, groups:loadGroupsGrid, curriculum:()=>{loadCurriculum();initCurriculumFilters();}, 'academic-plan':loadAcademicPlan, staff:loadStaff, subjects:loadSubjects, profile:loadProfile };
    if(loaders[id]) loaders[id]();
};

window.logout = function() { clearTimeout(inactivityTimer); currentUser=null; localStorage.removeItem('mksipt_token'); window.showToast('⏰ Сеанс завершён','warning'); setTimeout(()=>location.reload(),1500); };
window.closeGroupModal = function() { document.getElementById('group-list-modal')?.classList.remove('active'); };
window.closeEditGroupModal = function() { document.getElementById('edit-group-modal')?.classList.remove('active'); };
window.closeCreateGroupModal = function() { document.getElementById('create-group-modal')?.classList.remove('active'); };
window.closePasswordModal = function() { document.getElementById('password-modal')?.classList.remove('active'); };
window.closeAddUserModal = function() { document.getElementById('add-user-modal')?.classList.remove('active'); };

window.openPasswordModal = function(id, fio) { window._pwdUserId=id; document.getElementById('pwd-user-fio').textContent=`Пользователь: ${fio}`; document.getElementById('new-password').value=''; document.getElementById('confirm-password').value=''; document.getElementById('password-modal').classList.add('active'); };
window.submitPasswordChange = async function() {
    const pass=document.getElementById('new-password').value.trim(), confirm=document.getElementById('confirm-password').value.trim(), id=window._pwdUserId;
    if(!pass||pass.length<4) return window.showToast('⚠️ Пароль минимум 4 символа','warning');
    if(pass!==confirm) return window.showToast('❌ Пароли не совпадают','error');
    try { await window.apiFetch(`/admin/users/${id}/password`, {method:'PUT', body:JSON.stringify({password:pass})}); window.showToast('✅ Пароль изменён','success'); window.closePasswordModal(); } catch(e) { window.showToast(e.message||'Ошибка','error'); }
};

window.changeTheme = function() { const t=document.getElementById('app-theme')?.value; if(t){document.body.setAttribute('data-theme',t); localStorage.setItem('mksipt_theme',t); window.showToast('✅ Тема применена','success');} };
window.changePassword = function() { window.showToast('💡 Через администратора','info'); };
window.showForgotPassword = function() { window.showToast('💡 Обратитесь к методисту','info'); };

window.showToast = function(m, t='success') {
    const d=document.createElement('div'); d.textContent=m; d.style.cssText=`position:fixed;bottom:20px;right:20px;padding:15px 25px;border-radius:8px;color:#fff;z-index:3000;animation:fadeIn .3s;background:${t==='error'?'#e74c3c':t==='warning'?'#f39c12':'#27ae60'};`;
    document.body.appendChild(d); setTimeout(()=>d.remove(),3000);
};

window.loadTheme = function() { const t=localStorage.getItem('mksipt_theme')||'default'; document.body.setAttribute('data-theme',t); const e=document.getElementById('app-theme'); if(e) e.value=t; };