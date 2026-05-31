/** ЭЖ МКСиПТ | Авторизация и таймеры */
function initAuthForms() {
    document.getElementById('form-login')?.addEventListener('submit', async e => {
        e.preventDefault();
        try {
            const data = await window.apiFetch('/auth/login', { 
                method:'POST', 
                body: JSON.stringify({ fio: document.getElementById('login-fio').value.trim(), password: document.getElementById('login-pass').value }) 
            });
            localStorage.setItem('mksipt_token', data.token);
            await loginUser(data.user, true);
        } catch (err) {
            const u = getDB('users').find(x => x.fio?.toLowerCase()===document.getElementById('login-fio').value.trim().toLowerCase() && x.password===btoa(document.getElementById('login-pass').value));
            if (u) await loginUser(u, true);
            else window.showToast(err.message || '❌ Ошибка входа', 'error');
        }
    });
}

async function loginUser(user, newSession) {
    currentUser = user;
    if (newSession) currentUser.sessionEnd = Date.now() + (getObj('settings').sessionTimeout||30)*60000;
    
    document.getElementById('auth-modal')?.classList.remove('active');
    document.getElementById('app')?.classList.add('hidden');
    showToast('⏳ Загрузка данных...', 'info');

    // 🔹 ПРЕДЗАГРУЗКА ДАННЫХ ДО ОТРИСОВКИ ИНТЕРФЕЙСА
    try {
        await Promise.all([
            apiFetch('/users').then(d => { window.cachedUsers = d || []; }),
            apiFetch('/groups').then(d => { window.cachedGroups = d || []; })
        ]);
    } catch (err) {
        console.warn('⚠️ Предзагрузка не удалась, используем кэш');
        window.cachedUsers = getDB('users') || [];
        window.cachedGroups = getDB('groups') || [];
    }

    document.getElementById('user-display').textContent = user.fio?.split(' ')[0] || '-';
    const roleNames = { student:'Обучающийся', teacher:'Преподаватель', methodist:'Методист', deputy:'Зам. директора', director:'Директор', admin:'Администратор', sysadmin:'Администратор' };
    const rn = roleNames[user.role] || user.role;
    ['role-display','welcome-role-text','profile-role'].forEach(id => { const el=document.getElementById(id); if(el) el.textContent=rn; });

    document.getElementById('profile-student-fields')?.classList.toggle('hidden', user.role!=='student');
    document.getElementById('profile-teaching-field')?.classList.toggle('hidden', user.role!=='teacher');
    document.getElementById('profile-class-group-field')?.classList.toggle('hidden', user.role!=='teacher');
    
    if (user.role==='student') { 
        document.getElementById('profile-group').textContent=user.group||'-'; 
        document.getElementById('profile-course').textContent=(user.course||1)+' курс'; 
    } else if (user.role==='teacher') { 
        window.refreshProfileGroupNames(); 
        document.getElementById('session-timeout').value = getObj('settings').sessionTimeout||30; 
    }

    // 🔹 Теперь интерфейс рендерится только когда данные уже в кэше
    setTimeout(() => {
        document.getElementById('app').classList.remove('hidden');
        window.setupRoleUI();
        loadDashboard();
        startInactivityTimer();
    }, 400);
}

async function checkExistingSession() {
    if (!window.getToken()) return;
    try { window.cachedUsers = await window.apiFetch('/users'); } catch { window.cachedUsers = getDB('users'); }
}

let inactivityTimer = null;
function startInactivityTimer() {
    clearTimeout(inactivityTimer);
    ['mousemove','mousedown','keypress','scroll','touchstart','click'].forEach(e => document.addEventListener(e, resetInactivityTimer, true));
    inactivityTimer = setTimeout(window.logout, (getObj('settings').sessionTimeout||30)*60000);
}
function resetInactivityTimer() { clearTimeout(inactivityTimer); startInactivityTimer(); }
window.updateSessionTimeout = function() { const s=getObj('settings'); s.sessionTimeout=parseInt(document.getElementById('session-timeout').value); setObj('settings',s); window.showToast('✅ Тайм-аут обновлён','success'); resetInactivityTimer(); };

window.switchAuthTab = function(tab) {
    document.querySelectorAll('.switch-btn').forEach(b=>b.classList.remove('active'));
    document.querySelectorAll('.auth-form-content').forEach(f=>f.classList.add('hidden'));
    document.getElementById(tab==='login'?'btn-login':'btn-register')?.classList.add('active');
    document.getElementById(tab==='login'?'login-form':'register-form')?.classList.remove('hidden');
};
window.toggleRegFields = function() {
    const role = document.getElementById('reg-role')?.value;
    if(!role) return;
    document.getElementById('reg-student-fields')?.classList.toggle('hidden', role!=='student');
    document.getElementById('reg-group').required = role==='student';
    document.getElementById('reg-access-code-field')?.classList.toggle('hidden', role==='student');
};
window.updateSpecialtyDisplay = function() {
    const g = document.getElementById('reg-group')?.value;
    const spec = document.getElementById('reg-specialty');
    if(spec) spec.value = g ? CONFIG.SPECIALTIES[g.match(/[А-Я]{2,4}/)?.[0]] || '' : '';
};