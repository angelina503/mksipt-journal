/**
 * ЭЖ МКСиПТ | Версия 8.0 (PostgreSQL API + Роли + Группы + Исправления)
 */

// ==================== КОНФИГУРАЦИЯ ====================
const CONFIG = {
    SESSION_TIMEOUT: 30 * 60 * 1000,
    KEYS: {
        groups: 'mksipt_groups',
        settings: 'mksipt_settings',
        rating: 'mksipt_rating',
        groupRating: 'mksipt_group_rating',
        attendance: 'mksipt_attendance',
        grades: 'mksipt_grades',
        sessions: 'mksipt_sessions',
        certs: 'mksipt_certs'
    },
    // 🔹 Роли и их доступные вкладки
    ROLES: {
        student: ['dashboard', 'schedule', 'session', 'rating', 'attendance', 'certificates', 'grades', 'profile'],
        teacher: ['dashboard', 'schedule', 'journal', 'group-rating', 'groups', 'curriculum', 'academic-plan', 'certificates', 'profile'],
        methodist: ['dashboard', 'schedule', 'groups', 'curriculum', 'academic-plan', 'subjects', 'profile'],
        deputy: ['dashboard', 'schedule', 'groups', 'curriculum', 'academic-plan', 'profile'],
        admin: ['dashboard', 'schedule', 'groups', 'staff', 'subjects', 'profile'],
        sysadmin: ['dashboard', 'schedule', 'groups', 'staff', 'subjects', 'profile']
    },
    LESSON_TIMES: {
        '1': '08:30-10:00',
        '2': '10:20-11:50',
        '3': '12:40-14:10',
        '4': '14:30-16:00',
        '5': '16:20-17:50'
    },
    WEEKDAYS: ['Пн', 'Вт', 'Ср', 'Чт', 'Пт', 'Сб'],
    GROUPS: ["151ИСиП", "152ИСиП", "151ТПП", "151ТИК", "241ИСиП", "241ТИК", "331ИСиП", "441ИСиП"],
    SPECIALTIES: {
        "ИСиП": "Информ. системы",
        "ТПП": "Пищ. технологии",
        "ТИК": "Индустрия красоты"
    },
    SUBJECTS: ["Основы алгоритмизации", "Базы данных", "Веб-разработка", "Иностранный язык", "Физическая культура"]
};

// ==================== API-КЛИЕНТ ====================
const API_URL = (window.location.hostname === 'localhost' || window.location.hostname === '127.0.0.1')
  ? 'http://localhost:3000/api'
  : '/api';
const getToken = () => localStorage.getItem('mksipt_token');

async function apiFetch(endpoint, options = {}) {
    const token = getToken();
    const headers = { 'Content-Type': 'application/json', ...options.headers };
    if (token) headers['Authorization'] = `Bearer ${token}`;
    
    try {
        const res = await fetch(`${API_URL}${endpoint}`, { ...options, headers });
        if (!res.ok) {
            const err = await res.json().catch(() => ({ error: 'Ошибка сети' }));
            throw new Error(err.error || `HTTP ${res.status}`);
        }
        return await res.json();
    } catch (e) {
        // Fallback на localStorage если сервер недоступен
        console.log(`API fallback: ${endpoint}`);
        if (endpoint === '/users') return window.cachedUsers || getDB('users');
        if (endpoint === '/groups') return window.cachedGroups || getDB('groups');
        if (endpoint === '/student/certificates') return getObj(CONFIG.KEYS.certs)?.filter(c => c.studentId === currentUser?.id) || [];
        return [];
    }
}

// ==================== ГЛОБАЛЬНЫЕ ПЕРЕМЕННЫЕ ====================
let currentUser = null;
let inactivityTimer = null;
window.cachedUsers = [];
window.cachedGroups = [];

// 🔹 Хелпер: превращает массив ID групп в массив названий
function getGroupNamesByIds(ids) {
    if (!ids || !ids.length) return [];
    const groups = window.cachedGroups || [];
    return ids.map(id => {
        const found = groups.find(g => g.id == id); // == для сравнения числа и строки
        return found ? found.name : `Группа ID:${id}`;
    });
}
// 🔹 Обновляет профиль преподавателя, когда cachedGroups уже загружен
function refreshProfileGroupNames() {
    if (!currentUser || currentUser.role !== 'teacher') return;
    if (!window.cachedGroups?.length) return; // Ждём загрузки групп

    // Преподаваемые группы
    const teachingNames = getGroupNamesByIds(currentUser.teachingGroups);
    const elTeaching = document.getElementById('profile-teaching-list');
    if (elTeaching) elTeaching.innerHTML = teachingNames.length 
        ? teachingNames.map(g => `<span class="badge">${g}</span>`).join(' ') 
        : '<span style="color:gray">Группы не назначены</span>';

    // Классное руководство
    renderClassGroups();
}
// ==================== УТИЛИТЫ LOCALSTORAGE ====================
const getDB = (k) => { try { return JSON.parse(localStorage.getItem(CONFIG.KEYS[k])) || []; } catch { return []; } };
const setDB = (k, v) => localStorage.setItem(CONFIG.KEYS[k], JSON.stringify(v));
const getObj = (k) => { try { return JSON.parse(localStorage.getItem(CONFIG.KEYS[k])) || {}; } catch { return {}; } };
const setObj = (k, v) => localStorage.setItem(CONFIG.KEYS[k], JSON.stringify(v));

// ==================== ИНИЦИАЛИЗАЦИЯ ====================
document.addEventListener('DOMContentLoaded', () => {
    initDefaults();
    initAuthForms();
    checkExistingSession();
    loadTheme();
    populateSelects();
});

function initDefaults() {
    if (!localStorage.getItem(CONFIG.KEYS.groups)) {
        setDB('groups', CONFIG.GROUPS.map(g => ({
            name: g.trim(),
            specialty: CONFIG.SPECIALTIES[g.trim().match(/[А-Я]{2,4}/)?.[0]] || '',
            course: parseInt(g[0]) || 1,
            createdAt: new Date().toISOString()
        })));
    }
    if (!localStorage.getItem(CONFIG.KEYS.settings)) {
        setObj('settings', { accessCodes: { ...CONFIG.ACCESS_CODES }, sessionTimeout: 30 });
    }
    // Тестовые пользователи
    if (!getDB('users').find(u => u.role === 'sysadmin')) {
        const users = getDB('users');
        users.push({
            id: 999, fio: 'Админ Тест', password: btoa('admin123'),
            role: 'sysadmin', group: null, classGroups: [], teachingGroups: [], course: null
        });
        setDB('users', users);
    }
    if (!getDB('users').find(u => u.role === 'teacher')) {
        const users = getDB('users');
        users.push({
            id: 1, fio: 'Иванова М.П.', password: btoa('123456'),
            role: 'teacher', group: null, classGroups: ['151ИСиП'], teachingGroups: ['151ИСиП'], course: null
        });
        setDB('users', users);
    }
}

async function populateSelects() {
    const sg = document.getElementById('reg-group');
    if (sg) {
        try {
            const groups = await apiFetch('/groups');
            window.cachedGroups = groups;
            sg.innerHTML = '<option disabled selected>-- Выберите группу --</option>' +
                groups.map(g => `<option value="${g.name}">${g.name}</option>`).join('');
            // 🔹 Как только группы загрузились — обновляем профиль
            refreshProfileGroupNames();
        } catch {
            sg.innerHTML = '<option disabled selected>-- Выберите группу --</option>' +
                getDB('groups').map(g => `<option value="${g.name}">${g.name}</option>`).join('');
        }
    }
}


// ==================== ПЕРЕКЛЮЧЕНИЕ ВКЛАДОК ====================
window.switchTab = function(id) {
    // Скрываем все вкладки и снимаем активный класс с кнопок
    document.querySelectorAll('.tab-content').forEach(e => e.classList.add('hidden'));
    document.querySelectorAll('.nav-item').forEach(n => n.classList.remove('active'));
    
    // Показываем нужную вкладку и активируем кнопку
    document.getElementById(id)?.classList.remove('hidden');
    document.querySelector(`.nav-item[onclick="switchTab('${id}')"]`)?.classList.add('active');
    
    // 🔹 Загрузчики данных для каждой вкладки
    const loaders = {
        dashboard: loadDashboard,
        schedule: loadSchedule,
        session: loadSessionData,
        attendance: filterAttendance,
        grades: loadGrades,
        certificates: () => {
            if (currentUser?.role === 'teacher' || currentUser?.role === 'methodist') {
                loadStudentCertsForTeacher();
            } else {
                loadCertificates();
            }
        },
        rating: loadStudentRating,
        
        // 🔹 Журнал преподавателя
        journal: () => {
            loadJournal();
        },
        
        // 🔹 Рейтинг группы (преподаватель)
        'group-rating': () => {
            loadGroupRating();
        },
        
        // 🔹 Группы (сетка)
        groups: loadGroupsGrid,
        
        // 🔹 Учебная программа (КТП) — с инициализацией фильтров
        curriculum: () => {
            loadCurriculum();
            initCurriculumFilters();
        },
        
        // 🔹 Учебный план
        'academic-plan': loadAcademicPlan,
        
        // 🔹 Админ: Сотрудники
        staff: loadStaff,
        
        // 🔹 Админ: Дисциплины
        subjects: loadSubjects,
        
        // 🔹 Профиль пользователя
        profile: loadProfile
    };
    
    // Запускаем загрузчик, если он есть для этой вкладки
    if (loaders[id]) {
        loaders[id]();
    }
};

window.logout = function() {
    clearTimeout(inactivityTimer);
    currentUser = null;
    localStorage.removeItem('mksipt_token');
    showToast(' Сеанс завершён', 'warning');
    setTimeout(() => location.reload(), 1500);
};

window.closeGroupModal = function() { 
    document.getElementById('group-list-modal')?.classList.remove('active'); 
};

window.addGroupRatingEvent = function() {
    const group = document.getElementById('gr-group-select')?.value,
          period = document.getElementById('gr-period')?.value,
          month = document.getElementById('gr-month')?.value;
    const sid = document.getElementById('gr-student-select')?.value,
          pts = parseInt(document.getElementById('gr-event-type')?.value);
    
    if (!group || !sid) return showToast(' Выберите группу и студента', 'warning');
    
    const key = `${group}_${period}_${month}`, db = getObj('groupRating');
    if (!db[key]) db[key] = {};
    if (!db[key][sid]) db[key][sid] = { base: 50, bonus: 0, penalty: 0, total: 50 };
    
    if (pts > 0) db[key][sid].bonus += pts;
    else db[key][sid].penalty += Math.abs(pts);
    
    db[key][sid].total = db[key][sid].base + db[key][sid].bonus - db[key][sid].penalty;
    setObj('groupRating', db);
    showToast(' Рейтинг обновлён', 'success');
    loadGroupRating();
};


// 🔹 ОБРАБОТЧИК ВЫБРАННОГО ФАЙЛА
async function handlePlanFileUpload(e) {
    const file = e.target.files[0];
    if (!file) return;

    // Клиентская валидация
    const allowedTypes = [
        'application/pdf',
        'application/msword',
        'application/vnd.openxmlformats-officedocument.wordprocessingml.document'
    ];
    if (!allowedTypes.includes(file.type)) {
        return showToast(' Разрешены только PDF, DOC и DOCX', 'warning');
    }
    if (file.size > 10 * 1024 * 1024) {
        return showToast(' Файл слишком большой (макс. 10МБ)', 'warning');
    }

    // Запрос названия
    const title = prompt('Введите название учебного плана:', file.name.replace(/\.[^/.]+$/, ""));
    if (!title?.trim()) return showToast(' Загрузка отменена', 'info');

    showToast(' Чтение и отправка файла...', 'info');
    
    const reader = new FileReader();
    reader.onload = async () => {
        try {
            await apiFetch('/academic-plans', {
                method: 'POST',
                body: JSON.stringify({
                    title: title.trim(),
                    file_data: reader.result // Формат: data:application/pdf;base64,...
                })
            });
            showToast(' Учебный план успешно добавлен', 'success');
            loadAcademicPlan(); // Мгновенно обновляем таблицу
        } catch (err) {
            showToast(err.message || 'Ошибка загрузки', 'error');
        }
    };
    reader.onerror = () => showToast(' Ошибка чтения файла', 'error');
    reader.readAsDataURL(file);
}

window.addStaff = function() { showToast(' Используйте форму регистрации с кодом админа', 'info'); };

// 🔹 Удаление сотрудника
window.removeStaff = async function(id) {
    if (!confirm(' Удалить сотрудника?\nПривязанные данные могут стать недоступны.')) return;
    try {
        await apiFetch(`/admin/staff/${id}`, { method: 'DELETE' });
        showToast(' Сотрудник удалён', 'success');
        
        // Сбрасываем кэш, чтобы при обновлении загрузились свежие данные
        window.cachedAdminUsers = []; 
        loadStaff(); 
    } catch (e) {
        showToast(e.message || 'Ошибка удаления', 'error');
    }
};

// 🔹 Отчисление студента
window.expelFromGroup = async function(id) {
    const fio = prompt('Введите ФИО студента для подтверждения:');
    if (!fio) return;
    
    try {
        await apiFetch(`/users/${id}/expel`, { method: 'PUT' });
        showToast(' Студент отчислен из группы', 'success');
        
        // Сбрасываем кэш
        window.cachedAdminUsers = [];
        loadStaff(); 
    } catch (e) {
        showToast(e.message || 'Ошибка отчисления', 'error');
    }
};

// РЕДАКТИРОВАНИЕ ДИСЦИПЛИНЫ
window.editSubject = async function(id) {
    const nameEl = document.getElementById(`subj-name-${id}`);
    if (!nameEl) return showToast(' Элемент не найден', 'warning');
    
    const newName = prompt('Введите новое название:', nameEl.textContent.trim());
    if (!newName || !newName.trim()) return; // Отмена или пустое

    try {
        await apiFetch(`/admin/subjects/${id}`, { 
            method: 'PUT', 
            body: JSON.stringify({ name: newName.trim() }) 
        });
        showToast(' Название изменено', 'success');
        loadSubjects(); // Обновляем таблицу
    } catch (e) {
        showToast(e.message || 'Ошибка сохранения', 'error');
    }
};

window.addSubject = async function() {
    const name = document.getElementById('subj-name')?.value.trim();
    if (!name) return showToast(' Введите название', 'warning');
    try {
        await apiFetch('/admin/subjects', { method: 'POST', body: JSON.stringify({ name }) });
        showToast(' Дисциплина добавлена', 'success');
        document.getElementById('subj-name').value = '';
        loadSubjects();
    } catch (e) { showToast(e.message, 'error'); }
};

window.addClassGroup = async function() {
    if (currentUser?.role !== 'admin' && currentUser?.role !== 'sysadmin') {
        return showToast(' Назначение доступно только администратору', 'warning');
    }
    const g = prompt('Введите группу (напр. 151ИСиП):');
    if (g && (window.cachedGroups?.find(x => x.name.trim() === g.trim()) || getDB('groups').find(x => x.name.trim() === g.trim()))) {
        if (!currentUser.classGroups) currentUser.classGroups = [];
        if (!currentUser.classGroups.includes(g.trim())) {
            currentUser.classGroups.push(g.trim());
            const users = getDB('users');
            const uIdx = users.findIndex(u => u.id === currentUser.id);
            if (uIdx !== -1) { users[uIdx].classGroups = currentUser.classGroups; setDB('users', users); }
            renderClassGroups();
            setupRoleUI();
            showToast(' Группа назначена', 'success');
        }
    } else {
        showToast(' Группа не найдена', 'error');
    }
};
window.removeClassGroup = function(i) {
    currentUser.classGroups?.splice(i, 1);
    renderClassGroups();
    setupRoleUI();
};
window.changeTheme = function() {
    const t = document.getElementById('app-theme')?.value;
    if (t) {
        document.body.setAttribute('data-theme', t);
        localStorage.setItem('mksipt_theme', t);
        showToast(' Тема применена', 'success');
    }
};
window.changePassword = function() { showToast(' Смена пароля через администратора', 'info'); };
window.showForgotPassword = function() { showToast(' Обратитесь к методисту', 'info'); };
window.saveJournal = function() { showToast(' Журнал сохранён', 'success'); };


// ==================== АВТОРИЗАЦИЯ ====================
function initAuthForms() {
  // Оставляем ТОЛЬКО вход
  document.getElementById('form-login')?.addEventListener('submit', async e => {
    e.preventDefault();
    try {
      const data = await apiFetch('/auth/login', {
        method: 'POST',
        body: JSON.stringify({
          fio: document.getElementById('login-fio').value.trim(),
          password: document.getElementById('login-pass').value
        })
      });
      localStorage.setItem('mksipt_token', data.token);
      loginUser(data.user, true);
    } catch (err) {
      // Fallback на localStorage (для демо/оффлайн)
      const u = getDB('users').find(x =>
        x.fio?.toLowerCase() === document.getElementById('login-fio').value.trim().toLowerCase() &&
        x.password === btoa(document.getElementById('login-pass').value)
      );
      if (u) { loginUser(u, true); }
      else { showToast(err.message || '❌ Ошибка входа', 'error'); }
    }
  });
  // 🔹 Обработчик form-register УДАЛЁН
}

// ==================== ВХОД В СИСТЕМУ ====================
function loginUser(user, newSession) {
    currentUser = user;
    if (newSession) {
        currentUser.sessionEnd = Date.now() + (getObj('settings').sessionTimeout || 30) * 60 * 1000;
    }
    
    document.getElementById('auth-modal')?.classList.remove('active');
    document.getElementById('app')?.classList.remove('hidden');
    document.getElementById('user-display').textContent = user.fio?.split(' ')[0] || '-';
    
    const roleNames = {
        student: 'Обучающийся', teacher: 'Преподаватель', methodist: 'Методист',
        deputy: 'Зам. директора', director: 'Директор', admin: 'Администратор', sysadmin: 'Администратор'
    };
    const rn = roleNames[user.role] || user.role;
    ['role-display', 'welcome-role-text', 'profile-role'].forEach(id => {
        const el = document.getElementById(id);
        if (el) el.textContent = rn;
    });
    
    document.getElementById('profile-student-fields')?.classList.toggle('hidden', user.role !== 'student');
    document.getElementById('profile-teaching-field')?.classList.toggle('hidden', user.role !== 'teacher');
    document.getElementById('profile-class-group-field')?.classList.toggle('hidden', user.role !== 'teacher');

    if (user.role === 'student') {
        document.getElementById('profile-group').textContent = user.group || '-';
        document.getElementById('profile-course').textContent = (user.course || 1) + ' курс';
        document.getElementById('my-group').textContent = user.group || '-';
    } else if (user.role === 'teacher') {
    // 🔹 Преобразуем ID групп в названия
    const teachingNames = getGroupNamesByIds(user.teachingGroups);
    
    const el = document.getElementById('profile-teaching-list');
    if (el) {
        el.innerHTML = teachingNames.length ? 
            teachingNames.map(g => `<span class="badge">${g}</span>`).join(' ') : 
            '<span style="color:gray">Группы не назначены</span>';
    }
    document.getElementById('session-timeout').value = getObj('settings').sessionTimeout || 30;
    renderClassGroups(); // Перерисовываем с именами
}

    setTimeout(() => setupRoleUI(), 50);
    startInactivityTimer();
    loadDashboard();
}

async function checkExistingSession() {
    if (!getToken()) return;
    try {
        window.cachedUsers = await apiFetch('/users');
    } catch {
        window.cachedUsers = getDB('users');
    }
}

// ==================== ТАЙМЕР ====================
function startInactivityTimer() {
    clearTimeout(inactivityTimer);
    ['mousemove', 'mousedown', 'keypress', 'scroll', 'touchstart', 'click']
        .forEach(e => document.addEventListener(e, resetInactivityTimer, true));
    inactivityTimer = setTimeout(logout, (getObj('settings').sessionTimeout || 30) * 60000);
}
function resetInactivityTimer() { clearTimeout(inactivityTimer); startInactivityTimer(); }

function updateSessionTimeout() {
    const s = getObj('settings');
    s.sessionTimeout = parseInt(document.getElementById('session-timeout').value);
    setObj('settings', s);
    showToast(' Тайм-аут обновлён', 'success');
    resetInactivityTimer();
}

// ==================== УПРАВЛЕНИЕ РОЛЯМИ ====================
function setupRoleUI() {
    const role = currentUser?.role;
    if (!role) return;
    
    // Отображаем вкладки согласно ролям
    document.querySelectorAll('.nav-item').forEach(el => {
        const tabId = el.id.replace('nav-', '');
        const allowed = CONFIG.ROLES[role] || [];
        el.classList.toggle('hidden', !allowed.includes(tabId));
    });
    
    if (role === 'student' && (currentUser.course || 1) > 2) {
        document.getElementById('nav-rating')?.classList.add('hidden');
    }
    
    // 🔹 УДАЛЕНА проверка курсов преподавателя!
    // Она скрывала вкладку "Рейтинг группы" до загрузки cachedGroups.
    // Теперь вкладка видна всем преподавателям (как прописано в CONFIG.ROLES).

    const assignBtn = document.getElementById('btn-assign-class-group');
    if (assignBtn) assignBtn.classList.toggle('hidden', currentUser.role !== 'admin' && currentUser.role !== 'sysadmin');

    const createBtn = document.getElementById('btn-create-group');
    if (createBtn) createBtn.classList.toggle('hidden', !['admin', 'sysadmin'].includes(currentUser.role));
    
    const allowed = CONFIG.ROLES[role] || [];
    const firstAllowed = allowed.find(id => document.getElementById(id)) || 'dashboard';
    switchTab(firstAllowed);
}

// ==================== ВКЛАДКИ ====================
async function loadDashboard() {
    const now = new Date();
    const hour = now.getHours();
    const greeting = hour < 12 ? 'Доброе утро' : hour < 18 ? 'Добрый день' : 'Добрый вечер';
    const name = currentUser?.fio?.split(' ')[0] || 'Гость';
    
    document.getElementById('dashboard-greeting').textContent = `${greeting}, ${name}!`;
    document.getElementById('dashboard-subtitle').textContent = `Роль: ${CONFIG.ROLES[currentUser?.role]?.[0] || 'Пользователь'} • ${now.toLocaleDateString('ru-RU', {day:'numeric', month:'long'})}`;

    // 🔹 1. Статистика в зависимости от роли
    const statsGrid = document.getElementById('dashboard-stats');
    let statsHTML = '';

    if (currentUser?.role === 'student') {
        statsHTML += `<div class="stat-card"><div class="stat-number">${currentUser.group || '—'}</div><small> Моя группа (${currentUser.course || 1} курс)</small></div>`;
        statsHTML += `<div class="stat-card"><div class="stat-number">${CONFIG.WEEKDAYS[now.getDay() === 0 ? 6 : now.getDay()-1] || 'Вс'}</div><small> День недели</small></div>`;
        statsHTML += `<div class="stat-card"><div class="stat-number">—</div><small> Средний балл (в разработке)</small></div>`;
    } else if (currentUser?.role === 'teacher') {
        const tg = (currentUser.teachingGroups || []).length;
        const cg = (currentUser.classGroups || []).length;
        statsHTML += `<div class="stat-card"><div class="stat-number">${tg}</div><small> Преподаваемых групп</small></div>`;
        statsHTML += `<div class="stat-card"><div class="stat-number">${cg}</div><small> Классное руководство</small></div>`;
        statsHTML += `<div class="stat-card"><div class="stat-number">—</div><small> Заполнено журналов сегодня</small></div>`;
    } else {
        const allUsers = window.cachedUsers?.length ? window.cachedUsers : [];
        statsHTML += `<div class="stat-card"><div class="stat-number">${window.cachedGroups?.length || 0}</div><small> Всего групп</small></div>`;
        statsHTML += `<div class="stat-card"><div class="stat-number">${allUsers.filter(u=>u.role==='student').length || 0}</div><small> Студентов</small></div>`;
        statsHTML += `<div class="stat-card"><div class="stat-number">${allUsers.filter(u=>u.role==='teacher').length || 0}</div><small> Преподавателей</small></div>`;
    }
    statsGrid.innerHTML = statsHTML;

    // 🔹 2. Расписание на сегодня
    const scheduleBody = document.getElementById('schedule-today-body');
    scheduleBody.innerHTML = '<div style="text-align:center;color:#888;padding:20px">Загрузка...</div>';
    
    try {
        const allSchedule = await apiFetch('/schedule');
        const todayStr = now.toISOString().split('T')[0];
        let todayLessons = allSchedule.filter(s => s.date?.startsWith(todayStr));

        if (currentUser?.role === 'student') todayLessons = todayLessons.filter(s => s.group === currentUser.group);
        else if (currentUser?.role === 'teacher') todayLessons = todayLessons.filter(s => s.teacher === currentUser.fio);

        if (todayLessons.length === 0) {
            scheduleBody.innerHTML = '<p style="text-align:center;color:#666;padding:15px">На сегодня занятий нет </p>';
        } else {
            scheduleBody.innerHTML = `
                <table class="data-table" style="margin:0">
                    <thead><tr><th>Время</th><th>Дисциплина</th><th>${currentUser.role==='student'?'Ауд.':'Группа'}</th></tr></thead>
                    <tbody>${todayLessons.map(l => `<tr><td>${CONFIG.LESSON_TIMES[l.lesson] || l.lesson}</td><td>${l.subject}</td><td>${currentUser.role==='student'?(l.room||'-'):l.group}</td></tr>`).join('')}</tbody>
                </table>`;
        }
    } catch {
        scheduleBody.innerHTML = '<p style="color:red;text-align:center">Не удалось загрузить расписание</p>';
    }

    // 🔹 3. Быстрые действия
    const actionsList = document.getElementById('quick-actions-list');
    let actionsHTML = '';
    const role = currentUser?.role;
    if (role === 'student') {
        actionsHTML += `<button class="btn-outline btn-small" onclick="switchTab('grades')" style="width:100%;margin:5px 0"> Мои оценки</button>`;
        actionsHTML += `<button class="btn-outline btn-small" onclick="switchTab('attendance')" style="width:100%;margin:5px 0"> Явка</button>`;
        actionsHTML += `<button class="btn-outline btn-small" onclick="switchTab('rating')" style="width:100%;margin:5px 0"> Рейтинг</button>`;
    } else if (role === 'teacher') {
        actionsHTML += `<button class="btn-primary btn-small" onclick="switchTab('journal')" style="width:100%;margin:5px 0"> Открыть журнал</button>`;
        actionsHTML += `<button class="btn-outline btn-small" onclick="switchTab('schedule')" style="width:100%;margin:5px 0"> Мое расписание</button>`;
        actionsHTML += `<button class="btn-outline btn-small" onclick="switchTab('group-rating')" style="width:100%;margin:5px 0"> Рейтинг группы</button>`;
    } else if (role === 'admin' || role === 'methodist') {
        actionsHTML += `<button class="btn-primary btn-small" onclick="switchTab('groups')" style="width:100%;margin:5px 0"> Управление группами</button>`;
        actionsHTML += `<button class="btn-outline btn-small" onclick="switchTab('staff')" style="width:100%;margin:5px 0"> Пользователи</button>`;
        actionsHTML += `<button class="btn-outline btn-small" onclick="switchTab('curriculum')" style="width:100%;margin:5px 0"> Учебные программы</button>`;
    }
    actionsList.innerHTML = actionsHTML;

    // 🔹 4. Уведомления (демо-логика, легко заменить на API)
    const alertsDiv = document.getElementById('dashboard-alerts');
    const alerts = [];
    if (role === 'teacher') alerts.push(' Не забудьте заполнить журнал за вчера');
    if (role === 'student') {
        const daysLeft = Math.ceil((new Date('2026-06-30') - now)/(1000*60*60*24));
        alerts.push(` До конца семестра: ${daysLeft > 0 ? daysLeft + ' дней' : 'завершён'}`);
    }
    if (role === 'admin' || role === 'methodist') alerts.push(' Плановое обновление системы: 25.05');
    
    alertsDiv.innerHTML = alerts.length ? 
        alerts.map(a => `<div style="padding:10px;background:#fff3e0;border-left:4px solid #f39c12;margin:5px 0;font-size:0.9rem;border-radius:4px">${a}</div>`).join('') : 
        '<p style="color:#888;font-size:0.9rem;text-align:center">Нет новых уведомлений </p>';
}

function loadProfile() {
    const el = (id) => document.getElementById(id);
    if(el('profile-fio')) el('profile-fio').textContent = currentUser?.fio || '-';
    if(el('profile-role')) el('profile-role').textContent = currentUser?.role || '-';
    if(el('profile-group') && currentUser?.group) el('profile-group').textContent = currentUser.group;
    if(el('profile-course') && currentUser?.course) el('profile-course').textContent = currentUser.course + ' курс';
}

// === РАСПИСАНИЕ ===
async function loadSchedule() {
    const tbody = document.getElementById('schedule-body');
    if (!tbody) return;
    tbody.innerHTML = '<tr><td colspan="7" style="text-align:center">Загрузка...</td></tr>';
    
    try {
        let data = await apiFetch('/schedule');
        
        // 🔹 Сохраняем в глобальный кэш
        window.cachedSchedule = data;
        
        if (currentUser?.role === 'student' && currentUser?.group) {
            data = data.filter(s => s.group === currentUser.group);
        }
        const defaultView = currentUser?.role === 'teacher' ? 'my' : 'all';
        renderScheduleView(defaultView, null, data);
    } catch (err) {
        console.error(' Ошибка расписания:', err);
        tbody.innerHTML = '<tr><td colspan="7" style="color:red;text-align:center"> Не удалось загрузить расписание</td></tr>';
    }
}

function renderScheduleView(viewType, group, data) {
    // 🔹 1. Сначала получаем tbody (ОБЯЗАТЕЛЬНО в начале!)
    const tbody = document.getElementById('schedule-body');
    if (!tbody) {
        console.warn(' Элемент #schedule-body не найден');
        return;
    }
    
    // 🔹 2. Если данные не переданы — используем пустой массив
    if (!data || !Array.isArray(data)) data = [];
    
    // 🔹 3. Рендерим фильтры (только для преподавателя)
// 🔹 Блок с кнопками фильтров (ИСПРАВЛЕНО)
const container = document.getElementById('schedule-filters');
if (container && currentUser?.role === 'teacher') {
    // Преобразуем ID групп в названия
    const classGroupButtons = (currentUser.classGroups || []).map(gid => {
        const grp = (window.cachedGroups || []).find(g => g.id == gid);
        const groupName = grp ? grp.name : `Группа ${gid}`;
        const isActive = viewType === 'group' && group === groupName;
        
        // 🔹 Используем data-атрибут + обработчик через делегирование
        return `<button class="schedule-group-btn ${isActive ? 'btn-primary' : 'btn-outline'}" data-group="${groupName}"> ${groupName}</button>`;
    }).join('');
    
    container.innerHTML = `
        <button class="${viewType==='all'?'btn-primary':'btn-outline'}" data-view="all">Все расписание</button>
        <button class="${viewType==='my'?'btn-primary':'btn-outline'}" data-view="my">Мое расписание</button>
        ${classGroupButtons}
    `;
    
    // 🔹 Добавляем обработчики кликов (после вставки в DOM)
    setTimeout(() => {
        // Все расписание / Мое расписание
        container.querySelectorAll('[data-view]').forEach(btn => {
            btn.onclick = function() {
                const view = this.getAttribute('data-view');
                // 🔹 Используем кэшированные данные
                renderScheduleView(view, null, window.cachedSchedule || []);
            };
        });
        
        // Кнопки групп
        container.querySelectorAll('.schedule-group-btn').forEach(btn => {
            btn.onclick = function() {
                const grpName = this.getAttribute('data-group');
                // 🔹 Используем кэшированные данные
                renderScheduleView('group', grpName, window.cachedSchedule || []);
            };
        });
    }, 0);
}
    
    // 🔹 4. Фильтрация данных
   // 🔹 Фильтрация данных (должна быть после блока с кнопками)
let filtered = [];
const sourceData = data || window.cachedSchedule || []; // 🔹 Используем переданные данные или кэш

if (viewType === 'all') {
    filtered = sourceData;
} else if (viewType === 'my' && currentUser?.fio) {
    filtered = sourceData.filter(d => d.teacher?.trim() === currentUser.fio?.trim());
} else if (viewType === 'group' && group) {
    const targetGroup = group?.trim()?.toLowerCase();
    filtered = sourceData.filter(d => d.group?.trim()?.toLowerCase() === targetGroup);
}
    
    // 🔹 5. Отрисовка таблицы
    tbody.innerHTML = '';
    
    if (filtered.length === 0) {
        tbody.innerHTML = '<tr><td colspan="7" style="text-align:center;color:#666;padding:20px;">Нет занятий для отображения</td></tr>';
        return;
    }
    
    // Сортировка по дате и паре
    filtered.sort((a, b) => 
        new Date(a.date) - new Date(b.date) || parseInt(a.lesson) - parseInt(b.lesson)
    );
    
    // Рендер строк
    filtered.forEach(i => {
        const d = new Date(i.date);
        const weekday = CONFIG.WEEKDAYS[d.getDay() - 1] || 'Вс';
        tbody.innerHTML += `
            <tr>
                <td><b>${weekday}</b></td>
                <td>${i.lesson}</td>
                <td>${CONFIG.LESSON_TIMES[i.lesson] || ''}</td>
                <td>${i.subject || '-'}</td>
                <td>${i.group || '-'}</td>
                <td>${i.room || '-'}</td>
                <td>${i.teacher || '-'}</td>
            </tr>
        `;
    });
}

// === СЕССИЯ ===
function loadSessionData() {
    if (!currentUser || currentUser.role !== 'student') return;
    const c = document.getElementById('session-container');
    const course = currentUser.course || 1;
    const sem1 = (course - 1) * 2 + 1;
    const sem2 = sem1 + 1;
    
    c.innerHTML = `
        <div class="admin-filters" style="margin:15px 0;">
            <button id="btn-sem-${sem1}" class="btn-primary sem-tab" onclick="renderSession(${sem1})">${sem1}-й семестр</button>
            <button id="btn-sem-${sem2}" class="btn-outline sem-tab" onclick="renderSession(${sem2})">${sem2}-й семестр</button>
        </div>
        <div id="session-table"></div>
    `;
    renderSession(sem1);
}

function renderSession(sem) {
    document.querySelectorAll('.sem-tab').forEach(b => {
        b.classList.remove('btn-primary');
        b.classList.add('btn-outline');
    });
    document.getElementById(`btn-sem-${sem}`)?.classList.remove('btn-outline');
    document.getElementById(`btn-sem-${sem}`)?.classList.add('btn-primary');
    
    let data = getObj(CONFIG.KEYS.sessions)[`${currentUser.group}_sem${sem}`];
    if (!data) {
        data = [
            { subject: 'Иностранный язык', type: 'Зачет', grade: 'Зачтено' },
            { subject: 'Физическая культура', type: 'Зачет', grade: 'Зачтено' },
            sem % 2 === 0 
                ? { subject: 'Базы данных', type: 'Экзамен', grade: '4' } 
                : { subject: 'Основы алгоритмизации', type: 'Экзамен', grade: '5' }
        ];
    }
    
    let html = `<table class="data-table"><thead><tr><th>Дисциплина</th><th>Вид</th><th>Оценка</th></tr></thead><tbody>`;
    data.forEach(d => {
        const color = ['5', '4', 'Отл', 'Хор', 'Зачтено'].includes(d.grade) ? 'green' 
                  : ['2', 'Неуд'].includes(d.grade) ? 'red' : 'black';
        html += `<tr><td>${d.subject}</td><td>${d.type}</td><td style="color:${color};font-weight:bold">${d.grade}</td></tr>`;
    });
    document.getElementById('session-table').innerHTML = html + '</tbody></table>';
}

// === ЯВКА ===
function genMockAttendance() {
    let res = [], sts = ['present', 'present', 'absent', 'late'], now = new Date();
    for (let i = 0; i < 30; i++) {
        const d = new Date(now);
        d.setDate(now.getDate() - i);
        res.push({
            date: d.toISOString().split('T')[0],
            group: currentUser?.group || '151ИСиП',
            subject: CONFIG.SUBJECTS[i % CONFIG.SUBJECTS.length],
            lesson: (i % 5) + 1,
            status: sts[Math.floor(Math.random() * 4)]
        });
    }
    setObj(CONFIG.KEYS.attendance, res);
    return res;
}

function filterAttendance() {
    const t = document.getElementById('attendance-body'), s = document.getElementById('att-subject-filter');
    if (!t) return;
    
    const p = document.getElementById('att-period').value, sub = s.value;
    if (s.options.length <= 1) {
        s.innerHTML = '<option value="all">Все предметы</option>' + 
            CONFIG.SUBJECTS.map(x => `<option value="${x}">${x}</option>`).join('');
    }
    
    let r = getObj(CONFIG.KEYS.attendance);
    if (!r?.length) r = genMockAttendance();
    
    r = r.filter(x => x.group === currentUser?.group && (sub === 'all' || x.subject === sub))
         .filter(x => isDateInPeriod(x.date, p))
         .sort((a, b) => new Date(b.date) - new Date(a.date));
    
    t.innerHTML = '';
    if (!r.length) {
        t.innerHTML = '<tr><td colspan="4" style="text-align:center">Нет данных</td></tr>';
        return;
    }
    
    r.forEach(x => {
        const badge = x.status === 'present' 
            ? '<span class="badge" style="background:#e8f5e9;color:green">Была</span>'
            : x.status === 'late'
            ? '<span class="badge" style="background:#fff3e0;color:orange">Опозд.</span>'
            : '<span class="badge" style="background:#ffebee;color:red">НБ</span>';
        t.innerHTML += `<tr><td>${x.date.split('-').reverse().join('.')}</td><td>${x.subject}</td><td>${x.lesson} п.</td><td>${badge}</td></tr>`;
    });
}

// === ОЦЕНКИ ===
function genMockGrades() {
    let res = [], typ = ['Практическая', 'Лабораторная', 'Тест', 'Ответ у доски'], now = new Date();
    for (let i = 0; i < 30; i++) {
        const d = new Date(now);
        d.setDate(now.getDate() - i);
        res.push({
            date: d.toISOString().split('T')[0],
            group: currentUser?.group || '151ИСиП',
            subject: CONFIG.SUBJECTS[i % CONFIG.SUBJECTS.length],
            type: typ[i % 4],
            grade: Math.floor(Math.random() * 3) + 3
        });
    }
    setObj(CONFIG.KEYS.grades, res);
    return res;
}

// === ОЦЕНКИ (ИСПРАВЛЕНО: загрузка с API вместо генератора) ===
async function loadGrades() {
    const t = document.getElementById('grades-body');
    const s = document.getElementById('grade-subject-filter');
    if (!t) return;

    if (s && s.options.length <= 1) {
        s.innerHTML = '<option value="all">Все предметы</option>' + 
            CONFIG.SUBJECTS.map(x => `<option value="${x}">${x}</option>`).join('');
    }

    const p = document.getElementById('grade-period')?.value || 'all';
    const sub = s?.value || 'all';
    t.innerHTML = '<tr><td colspan="4" style="text-align:center"> Загрузка...</td></tr>';

    try {
        const rows = await apiFetch('/student/grades');
        
        let filtered = rows;
        if (sub !== 'all') filtered = filtered.filter(x => x.subject === sub);
        filtered = filtered.filter(x => isDateInPeriod(x.date, p));
        filtered.sort((a, b) => new Date(b.date) - new Date(a.date));

        if (filtered.length === 0) {
            t.innerHTML = '<tr><td colspan="4" style="text-align:center;color:#666">Оценок пока нет</td></tr>';
            return;
        }

        t.innerHTML = filtered.map(x => {
            const c = parseInt(x.grade) >= 4 ? 'green' : parseInt(x.grade) < 3 ? 'red' : 'black';
            return `<tr>
                <td>${new Date(x.date).toLocaleDateString('ru-RU')}</td>
                <td>${x.subject}</td>
                <td>${x.type || 'Журнал'}</td>
                <td style="font-weight:bold;color:${c}">${x.grade}</td>
            </tr>`;
        }).join('');
    } catch (err) {
        t.innerHTML = '<tr><td colspan="4" style="text-align:center;color:var(--color-red-500)"> Ошибка загрузки</td></tr>';
    }
}

// === ЯВКА (ИСПРАВЛЕНО: загрузка с API вместо генератора) ===
async function filterAttendance() {
    const t = document.getElementById('attendance-body');
    const s = document.getElementById('att-subject-filter');
    if (!t) return;

    const p = document.getElementById('att-period')?.value || 'all';
    const sub = s?.value || 'all';
    
    if (s && s.options.length <= 1) {
        s.innerHTML = '<option value="all">Все предметы</option>' + 
            CONFIG.SUBJECTS.map(x => `<option value="${x}">${x}</option>`).join('');
    }

    t.innerHTML = '<tr><td colspan="4" style="text-align:center"> Загрузка...</td></tr>';

    try {
        const rows = await apiFetch('/student/attendance');
        
        let filtered = rows;
        if (sub !== 'all') filtered = filtered.filter(x => x.subject === sub);
        filtered = filtered.filter(x => isDateInPeriod(x.date, p));
        filtered.sort((a, b) => new Date(b.date) - new Date(a.date));

        if (filtered.length === 0) {
            t.innerHTML = '<tr><td colspan="4" style="text-align:center;color:#666">Данных о явке нет</td></tr>';
            return;
        }

        t.innerHTML = filtered.map(x => {
            const statusMap = {
                'present': '<span class="badge" style="background:#e8f5e9;color:green"> Присутствует</span>',
                'late': '<span class="badge" style="background:#fff3e0;color:orange"> Опоздание</span>',
                'absent': '<span class="badge" style="background:#ffebee;color:red"> Отсутствует</span>',
                'sick': '<span class="badge" style="background:#e3f2fd;color:#1976d2"> По болезни</span>'
            };
            const badge = statusMap[x.status] || `<span class="badge">${x.status}</span>`;
            return `<tr>
                <td>${new Date(x.date).toLocaleDateString('ru-RU')}</td>
                <td>${x.subject}</td>
                <td>${x.lesson} п.</td>
                <td>${badge}</td>
            </tr>`;
        }).join('');
    } catch (err) {
        t.innerHTML = '<tr><td colspan="4" style="text-align:center;color:var(--color-red-500)"> Ошибка загрузки</td></tr>';
    }
}

// === МОИ СПРАВКИ (СТУДЕНТ) ===
async function loadCertificates() {
    const tbody = document.getElementById('cert-body');
    if (!tbody) return;
    try {
        const rows = await apiFetch('/student/certificates');
        tbody.innerHTML = rows.length ? rows.map(r => 
            `<tr><td>${new Date(r.created_at).toLocaleDateString()}</td><td>${r.file_name}</td><td>${r.description || '-'}</td></tr>`
        ).join('') : '<tr><td colspan="3" style="text-align:center">Нет справок</td></tr>';
    } catch {
        const myCerts = (getObj(CONFIG.KEYS.certs)||[]).filter(c => c.studentId === currentUser?.id);
        tbody.innerHTML = myCerts.length ? myCerts.map(c => 
            `<tr><td>${new Date(c.date).toLocaleDateString()}</td><td>${c.fileName}</td><td>${c.desc}</td></tr>`
        ).join('') : '<tr><td colspan="3" style="text-align:center">Нет справок</td></tr>';
    }
}

// === СПРАВКИ СТУДЕНТОВ (ДЛЯ ПРЕПОДАВАТЕЛЯ/МЕТОДИСТА) ===
async function loadStudentCertsForTeacher() {
    const tbody = document.getElementById('cert-body');
    const uploadForm = document.querySelector('#certificates .admin-filters');
    
    if (uploadForm) uploadForm.style.display = 'none'; // Скрываем форму загрузки
    if (!tbody) return;
    
    tbody.innerHTML = '<tr><td colspan="5" style="text-align:center"> Загрузка...</td></tr>';

    try {
        const certs = await apiFetch('/student/certificates');
        
        if (!certs || certs.length === 0) {
            tbody.innerHTML = '<tr><td colspan="5" style="text-align:center;color:#666">Справок у ваших студентов нет</td></tr>';
            return;
        }

        tbody.innerHTML = certs.map(c => `
            <tr>
                <td>${new Date(c.created_at).toLocaleDateString('ru-RU')}</td>
                <td>
                    <b>${c.fio || 'Неизвестно'}</b>
                    <br><span class="badge" style="margin-top:6px">${c.group_name || 'Без группы'}</span>
                </td>
                <td>${c.file_name}</td>
                <td>${c.description || '-'}</td>
                <td><button class="btn-primary btn-small" onclick="openCertFile(${c.id})"> Открыть</button></td>
            </tr>
        `).join('');
    } catch (err) {
        tbody.innerHTML = `<tr><td colspan="5" style="text-align:center;color:var(--color-red-500)"> Ошибка: ${err.message}</td></tr>`;
    }
}

// 🔹 ФУНКЦИЯ ОТКРЫТИЯ ФАЙЛА (добавьте в конец script.js)
window.openCertFile = async function(id) {
    try {
        const { file_data, file_name } = await apiFetch(`/student/certificates/${id}/file`);
        if (!file_data) return showToast(' Файл пуст или не найден', 'warning');
        
        // Открываем в чистой вкладке через iframe
        const win = window.open('about:blank', '_blank');
        win.document.write(`
            <html><head><title>${file_name}</title>
            <style>body{margin:0;background:#f5f5f5;} iframe{width:100vw;height:100vh;border:none;}</style>
            </head><body>
            <iframe src="${file_data}"></iframe>
            <p style="text-align:center;margin-top:5px;color:#666;font-size:14px">
                Если файл не отобразился, <a href="${file_data}" download="${file_name}">нажмите здесь для скачивания</a>
            </p></body></html>
        `);
    } catch (e) {
        showToast(' Не удалось открыть: ' + e.message, 'error');
    }
};

function uploadCertificate() {
    const f = document.getElementById('cert-file').files[0];
    if (!f) return showToast(' Выберите файл', 'warning');
    
    const reader = new FileReader();
    reader.onload = async () => {
        try {
            await apiFetch('/student/certificates', {
                method: 'POST',
                body: JSON.stringify({
                    file_name: f.name,
                    file_data: reader.result,
                    description: document.getElementById('cert-desc').value
                })
            });
            showToast(' Справка загружена', 'success');
            loadCertificates();
        } catch {
            const certs = getObj(CONFIG.KEYS.certs) || [];
            certs.push({
                studentId: currentUser?.id, 
                fio: currentUser?.fio, 
                group: currentUser?.group,
                fileName: f.name, 
                desc: document.getElementById('cert-desc').value, 
                date: new Date().toISOString()
            });
            setObj(CONFIG.KEYS.certs, certs);
            showToast(' Справка загружена (локально)', 'success');
            loadCertificates();
        }
    };
    reader.readAsDataURL(f);
}

// === ЛИЧНЫЙ РЕЙТИНГ ===
// === ЛИЧНЫЙ РЕЙТИНГ (ИСПРАВЛЕНО: работа с ID и названиями групп) ===
function loadStudentRating() {
    // Доступно только для студентов 1-2 курсов
    if (!currentUser || currentUser.role !== 'student' || (currentUser.course || 1) > 2) {
        // Если не студент или курс > 2 — скрываем вкладку или показываем заглушку
        const tbody = document.getElementById('rating-table-body');
        if (tbody) {
            tbody.innerHTML = currentUser?.role !== 'student' 
                ? '<tr><td colspan="6" style="text-align:center">Рейтинг доступен только обучающимся</td></tr>'
                : '<tr><td colspan="6" style="text-align:center">Рейтинг доступен только на 1-2 курсах</td></tr>';
        }
        return;
    }
    
    const tbody = document.getElementById('rating-table-body');
    if (!tbody) return;
    
    // 🔹 1. Получаем корректное название группы для ключа рейтинга
    let groupKey = currentUser.group; // по умолчанию берём из currentUser
    
    // Если в currentUser.group нет названия (undefined/null), ищем по group_id в кэше
    if (!groupKey && currentUser.group_id && window.cachedGroups?.length) {
        const grp = window.cachedGroups.find(g => g.id == currentUser.group_id);
        if (grp) groupKey = grp.name;
    }
    
    // Формируем ключ: "151ИСиП_month"
    const ratingKey = `${groupKey}_month`;
    const db = getObj('rating');
    
    // 🔹 2. Загружаем студентов (с сервера или localStorage)
    let users = [];
    if (window.cachedUsers?.length) {
        users = window.cachedUsers;
    } else {
        users = getDB('users');
    }
    
    // 🔹 3. Фильтруем студентов ПО НАЗВАНИЮ группы (надёжное сравнение)
    const students = users
        .filter(u => {
            if (u.role !== 'student') return false;
            // Сравниваем: u.group (название) с groupKey (название)
            // Или: u.group_id (число) с currentUser.group_id (число)
            return u.group === groupKey || (u.group_id && currentUser.group_id && u.group_id == currentUser.group_id);
        })
        .sort((a, b) => (a.fio || '').localeCompare(b.fio || ''));
    
    tbody.innerHTML = '';
    
    if (!students.length) {
        tbody.innerHTML = '<tr><td colspan="6" style="text-align:center;color:#666">В вашей группе нет студентов</td></tr>';
        return;
    }
    
    // 🔹 4. Отрисовка таблицы рейтинга
    students.forEach((s, i) => {
        // Получаем рейтинг студента или дефолтное значение
        const r = db[ratingKey]?.[s.id] || { base: 50, bonus: 0, penalty: 0, total: 50 };
        
        // Медали для топ-3
        const medal = i === 0 ? '🥇' : i === 1 ? '🥈' : i === 2 ? '🥉' : `<span style="color:#666">${i + 1}</span>`;
        
        tbody.innerHTML += `
            <tr>
                <td style="font-size:1.2rem">${medal}</td>
                <td><b>${s.fio || '-'}</b></td>
                <td>${r.base}</td>
                <td style="color:#27ae60;font-weight:bold">+${r.bonus}</td>
                <td style="color:#e74c3c;font-weight:bold">−${r.penalty}</td>
                <td style="font-size:1.1rem;font-weight:bold;color:#2c3e50">${r.total}</td>
            </tr>
        `;
    });
}

// === ЖУРНАЛ ===
// ==================== ЖУРНАЛ ПРЕПОДАВАТЕЛЯ (ИСПРАВЛЕНО) ====================




// ==================== МОДАЛЬНЫЕ ОКНА ГРУПП ====================

// 🔹 Открыть модалку редактирования
window.openEditGroupModal = async function(groupName) {
    const modal = document.getElementById('edit-group-modal');
    if (!modal) return showToast('Ошибка: модальное окно не найдено', 'error');

    document.getElementById('edit-group-old-name').value = groupName;
    document.getElementById('edit-group-name').value = groupName;
    document.getElementById('edit-group-course').value = '1';
    document.getElementById('edit-group-specialty').value = '';
    document.getElementById('edit-group-students-list').innerHTML = '<p style="text-align:center;color:#888;">Загрузка...</p>';
    modal.classList.add('active');

    try {
        const groups = window.cachedGroups || await apiFetch('/groups');
        const group = groups.find(g => g.name === groupName);
        if (group) {
            document.getElementById('edit-group-specialty').value = group.specialty || '';
            document.getElementById('edit-group-course').value = group.course || 1;
        }
        const students = await apiFetch(`/groups/${groupName}/students`);
        const listEl = document.getElementById('edit-group-students-list');
        listEl.innerHTML = students.length ?
            students.map(s => `
                <div class="student-row">
                    <span>${s.fio} <small>(Курс ${s.course})</small></span>
                    <button class="btn-danger btn-small" onclick="expelStudent(${s.id}, '${s.fio.replace(/'/g, "\\'")}')">Отчислить</button>
                </div>`).join('') :
            '<div style="padding:15px;text-align:center;color:#888;">Студентов нет</div>';
    } catch (e) { showToast('Ошибка загрузки данных группы', 'error'); }
};

window.closeEditGroupModal = function() {
    document.getElementById('edit-group-modal').classList.remove('active');
};

window.saveGroupChanges = async function() {
    const oldName = document.getElementById('edit-group-old-name').value;
    const name = document.getElementById('edit-group-name').value.trim();
    const specialty = document.getElementById('edit-group-specialty').value.trim();
    const course = document.getElementById('edit-group-course').value;
    if (!name) return showToast('Введите название группы', 'warning');

    try {
        await apiFetch(`/groups/${oldName}`, { method: 'PUT', body: JSON.stringify({ name, specialty, course }) });
        showToast('Данные группы обновлены', 'success');
        closeEditGroupModal();
        loadGroupsGrid();
    } catch (err) { showToast(err.message || 'Ошибка сохранения', 'error'); }
};

// 🔹 Открыть модалку куратора
window.openCuratorModal = async function(groupName) {
    const modal = document.getElementById('curator-modal');
    if (!modal) return showToast('Ошибка: модальное окно не найдено', 'error');

    document.getElementById('curator-modal-group-name').textContent = groupName;
    document.getElementById('curator-select').innerHTML = '<option value="">Загрузка преподавателей...</option>';
    document.getElementById('curator-current-info').textContent = '';
    modal.classList.add('active');

    try {
        const teachers = await apiFetch('/users?role=teacher');
        const currentCurator = await apiFetch(`/groups/${groupName}/curator`).catch(() => ({ id: null, fio: null }));

        let options = `<option value="">-- Не назначен (снять куратора) --</option>`;
        teachers.forEach(t => {
            const selected = (t.id == currentCurator.id) ? 'selected' : '';
            const mark = (t.id == currentCurator.id) ? ' (текущий)' : '';
            options += `<option value="${t.id}" ${selected}>${t.fio}${mark}</option>`;
        });
        document.getElementById('curator-select').innerHTML = options;

        if (currentCurator.fio) {
            document.getElementById('curator-current-info').innerHTML = `👉 Текущий куратор: <b>${currentCurator.fio}</b>`;
        } else {
            document.getElementById('curator-current-info').textContent = '👉 Куратор не назначен';
        }
    } catch (err) { showToast('Ошибка загрузки данных: ' + err.message, 'error'); }
};

window.closeCuratorModal = function() {
    document.getElementById('curator-modal').classList.remove('active');
};

window.saveCurator = async function() {
    const groupName = document.getElementById('curator-modal-group-name').textContent;
    const teacherIdVal = document.getElementById('curator-select').value;
    const teacherId = teacherIdVal ? parseInt(teacherIdVal) : null;

    try {
        await apiFetch(`/groups/${groupName}/assign-curator`, {
            method: 'PUT',
            body: JSON.stringify({ teacher_id: teacherId })
        });
        showToast('Куратор успешно обновлён', 'success');
        closeCuratorModal();
        loadGroupsGrid();
    } catch (err) { showToast(err.message || 'Ошибка сохранения', 'error'); }
};

// 🔹 Удаление группы (кастомное окно)
window.openDeleteGroupModal = function(groupName) {
    document.getElementById('delete-group-name').textContent = `«${groupName}»`;
    window._deleteTargetGroup = groupName;
    document.getElementById('delete-group-modal').classList.add('active');
};

window.closeDeleteGroupModal = function() {
    document.getElementById('delete-group-modal').classList.remove('active');
    window._deleteTargetGroup = null;
};

window.confirmDeleteGroup = async function() {
    const groupName = window._deleteTargetGroup;
    if (!groupName) return;
    try {
        await apiFetch(`/groups/${groupName}`, { method: 'DELETE' });
        showToast(`Группа «${groupName}» удалена`, 'success');
        closeDeleteGroupModal();
        loadGroupsGrid();
    } catch (err) { showToast(err.message || 'Ошибка удаления', 'error'); }
};

// 🔹 ОБНОВЛЁННАЯ СЕТКА ГРУПП (кнопки теперь вызывают модалки)
async function loadGroupsGrid() {
    const grid = document.getElementById('groups-grid');
    if (!grid) return;
    grid.innerHTML = '<p style="text-align:center;padding:20px;">Загрузка групп...</p>';
    try {
        const groups = await apiFetch('/groups');
        window.cachedGroups = groups;
        const isTeacher = currentUser?.role === 'teacher';
        const isAdmin = ['admin', 'sysadmin'].includes(currentUser?.role);
        
        let visibleGroups = groups;
        if (isTeacher) {
            const allowed = new Set([...(currentUser.teachingGroups || []), ...(currentUser.classGroups || [])]);
            visibleGroups = groups.filter(g => allowed.has(g.id));
        }
        
        if (visibleGroups.length === 0) {
            grid.innerHTML = '<div class="empty-state"><i class="fas fa-info-circle"></i><h3>Нет доступных групп</h3></div>';
            return;
        }

        grid.innerHTML = '';
        const curators = await Promise.all(visibleGroups.map(async g => {
            try { const cur = await apiFetch(`/groups/${g.name}/curator`); return cur.fio; } catch { return null; }
        }));
        
        visibleGroups.forEach((g, idx) => {
            const curatorFio = curators[idx];
            const curatorBadge = curatorFio 
                ? `<div style="margin-bottom:8px;"><span class="badge" style="background:#e0f2fe;color:#0369a1;">👤 ${curatorFio}</span></div>` 
                : `<div style="margin-bottom:8px;"><span style="color:#999;font-size:0.85rem;">👤 Куратор не назначен</span></div>`;
            
            const adminBtns = isAdmin ? `
                <button class="btn-small btn-outline" onclick="event.stopPropagation(); openEditGroupModal('${g.name}')" title="Редактировать">✏️ Изменить</button>
                <button class="btn-small btn-outline" onclick="event.stopPropagation(); openCuratorModal('${g.name}')" title="Куратор">👤 Куратор</button>
                <button class="btn-small btn-danger" onclick="event.stopPropagation(); openDeleteGroupModal('${g.name}')" title="Удалить">🗑️</button>
            ` : '';

            grid.innerHTML += `
                <div class="group-card" onclick="openGroupModal('${g.name}')">
                    <h4>📋 ${g.name}</h4>
                    <p>Курс: ${g.course} | Специальность: ${g.specialty}</p>
                    ${curatorBadge}
                    <div class="group-actions" style="margin-top:10px; display:flex; gap:8px; flex-wrap:wrap;">
                        ${adminBtns}
                    </div>
                </div>
            `;
        });
    } catch (err) {
        grid.innerHTML = `<p style="text-align:center;color:red;">Ошибка: ${err.message}</p>`;
    }
}


// === РЕЙТИНГ ГРУППЫ (ИСПРАВЛЕНО: автозагрузка + чистый синтаксис) ===
function loadGroupRating() {
    const gs = document.getElementById('gr-group-select');
    const ps = document.getElementById('gr-period');
    const ms = document.getElementById('gr-month');
    
    if (!gs || !ps) return;

    // 1. Заполняем список групп (только 1-2 курс для преподавателя)
    if (gs.options.length <= 1) {
        let availableGroupIds = [];
        if (currentUser?.role === 'teacher') {
            availableGroupIds = (currentUser.classGroups || []).filter(gid => {
                const grp = window.cachedGroups?.find(g => g.id == gid);
                return grp && (grp.course === 1 || grp.course === 2);
            });
        } else if (window.cachedGroups?.length) {
            availableGroupIds = window.cachedGroups
                .filter(g => g.course === 1 || g.course === 2)
                .map(g => g.id);
        }

        gs.innerHTML = '<option value="">Выберите группу</option>' +
            availableGroupIds.map(gid => {
                const grp = window.cachedGroups?.find(g => g.id == gid);
                return `<option value="${grp?.name || ''}">${grp?.name || `Группа ${gid}`}</option>`;
            }).join('');
    }

    // 2. Периоды
    if (ps.options.length <= 1) {
        ps.innerHTML = `
            <option value="month"> Месяц</option>
            <option value="semester"> Семестр</option>
            <option value="year"> Год</option>
        `;
    }

    // 3. Обновление второго выпадающего списка
    function updatePeriodDropdown(period) {
        let html = '';
        const now = new Date();
        if (period === 'month') {
            const months = ['Январь','Февраль','Март','Апрель','Май','Июнь','Июль','Август','Сентябрь','Октябрь','Ноябрь','Декабрь'];
            html = months.map((m, i) => `<option value="${i+1}" ${i===now.getMonth()?'selected':''}>${m}</option>`).join('');
        } else if (period === 'semester') {
            html = `<option value="1">1 семестр (осень)</option><option value="2">2 семестр (весна)</option>`;
        } else if (period === 'year') {
            const y = now.getFullYear();
            html = `<option value="${y}">${y}</option><option value="${y-1}">${y-1}</option>`;
        }
        if (ms) ms.innerHTML = html;
    }

    // 4. Инициализация
    updatePeriodDropdown(ps.value || 'month');

    // 5. Обработчики (прямое назначение предотвращает дублирование)
    gs.onchange = function() {
        updatePeriodDropdown(ps.value);
        if (this.value) loadGroupRatingData();
    };
    ps.onchange = function() {
        updatePeriodDropdown(this.value);
        if (gs.value) loadGroupRatingData();
    };
    if (ms) ms.onchange = function() {
        if (gs.value) loadGroupRatingData();
    };

    // 6. Автозагрузка, если группа уже выбрана
    if (gs.value) loadGroupRatingData();
}

// 🔹 Загрузка данных рейтинга
function loadGroupRatingData() {
    const group = document.getElementById('gr-group-select')?.value;
    const period = document.getElementById('gr-period')?.value || 'month';
    const periodValue = document.getElementById('gr-month')?.value;
    const tb = document.getElementById('group-rating-body');
    const ss = document.getElementById('gr-student-select');

    if (!group) {
        if (tb) tb.innerHTML = '<tr><td colspan="6" style="text-align:center;color:#666">Выберите группу для отображения рейтинга</td></tr>';
        return;
    }
    if (!tb) return;

    tb.innerHTML = '<tr><td colspan="6" style="text-align:center"> Загрузка...</td></tr>';

    const key = `${group}_${period}_${periodValue}`;
    const db = getObj('groupRating');
    const groupData = db[key] || {};

    // Получаем студентов группы
    let users = window.cachedUsers?.length ? window.cachedUsers : getDB('users');
    let students = users.filter(u => 
        u.role === 'student' && 
        (u.group === group || (u.group_id && window.cachedGroups?.find(g => g.name === group)?.id == u.group_id))
    ).sort((a, b) => (a.fio || '').localeCompare(b.fio || ''));

    // Обновляем селект студентов для добавления событий
    if (ss) {
        ss.innerHTML = '<option value="">Выберите студента</option>' +
            students.map(s => `<option value="${s.id}">${s.fio}</option>`).join('');
    }

    if (!students.length) {
        tb.innerHTML = '<tr><td colspan="6" style="text-align:center;color:#666">В группе нет студентов</td></tr>';
        return;
    }

    // Сортировка по рейтингу (убывание)
    students.sort((a, b) => {
        const totalA = groupData[a.id]?.total ?? 50;
        const totalB = groupData[b.id]?.total ?? 50;
        return totalB - totalA;
    });

    // Отрисовка таблицы
    tb.innerHTML = students.map((s, i) => {
        const r = groupData[s.id] || { base: 50, bonus: 0, penalty: 0, total: 50 };
        const medal = i === 0 ? '🥇' : i === 1 ? '🥈' : i === 2 ? '🥉' : `<span style="color:#666">${i + 1}</span>`;
        return `
            <tr>
                <td style="font-size:1.2rem">${medal}</td>
                <td><b>${s.fio || '-'}</b></td>
                <td>${r.base}</td>
                <td style="color:#27ae60;font-weight:bold">+${r.bonus}</td>
                <td style="color:#e74c3c;font-weight:bold">−${r.penalty}</td>
                <td style="font-size:1.1rem;font-weight:bold;color:#2c3e50">${r.total}</td>
            </tr>
        `;
    }).join('');
}

// 🔹 Добавление события в рейтинг
window.addGroupRatingEvent = function() {
    const group = document.getElementById('gr-group-select')?.value;
    const period = document.getElementById('gr-period')?.value || 'month';
    const periodValue = document.getElementById('gr-month')?.value;
    const sid = document.getElementById('gr-student-select')?.value;
    const pts = parseInt(document.getElementById('gr-event-type')?.value);

    if (!group || !sid) return showToast(' Выберите группу и студента', 'warning');

    const key = `${group}_${period}_${periodValue}`;
    const db = getObj('groupRating');
    if (!db[key]) db[key] = {};
    if (!db[key][sid]) db[key][sid] = { base: 50, bonus: 0, penalty: 0, total: 50 };

    if (pts > 0) db[key][sid].bonus += pts;
    else db[key][sid].penalty += Math.abs(pts);

    db[key][sid].total = db[key][sid].base + db[key][sid].bonus - db[key][sid].penalty;
    setObj('groupRating', db);

    showToast(' Рейтинг обновлён', 'success');
    loadGroupRatingData(); // Автообновление таблицы
};

// 🔹 Отдельная функция для загрузки данных рейтинга (без перерисовки селектов)
// 🔹 Отдельная функция для загрузки данных рейтинга (ИСПРАВЛЕНА СОРТИРОВКА)
// 🔹 Отдельная функция для загрузки данных рейтинга (ПОЛНОСТЬЮ ИСПРАВЛЕНА)
function loadGroupRatingData() {
    // 🔹 1. СНАЧАЛА получаем все значения из DOM
    const group = document.getElementById('gr-group-select')?.value;
    const period = document.getElementById('gr-period')?.value || 'month';
    const periodValue = document.getElementById('gr-month')?.value;
    const tb = document.getElementById('group-rating-body');
    const ss = document.getElementById('gr-student-select');
    
    // 🔹 2. Валидация
    if (!group) {
        if (tb) tb.innerHTML = '<tr><td colspan="6" style="text-align:center;color:#666">Выберите группу для отображения рейтинга</td></tr>';
        return;
    }
    
    if (!tb) return;
    tb.innerHTML = '<tr><td colspan="6" style="text-align:center">Загрузка...</td></tr>';
    
    // 🔹 3. Заполняем список студентов в группе (для добавления событий)
    if (ss) {
        let users = window.cachedUsers?.length ? window.cachedUsers : getDB('users');
        const allStudents = users.filter(u => 
            u.role === 'student' && 
            (u.group === group || (u.group_id && window.cachedGroups?.find(g => g.name === group)?.id == u.group_id))
        );
        // В выпадающем списке оставляем алфавит для удобства поиска
        ss.innerHTML = '<option value="">Выберите студента</option>' + 
            allStudents.sort((a, b) => (a.fio||'').localeCompare(b.fio||'')).map(s => `<option value="${s.id}">${s.fio}</option>`).join('');
    }
    
    // 🔹 4. Формируем ключ ПОСЛЕ того, как все переменные определены
    const key = `${group}_${period}_${periodValue}`;
    
    // 🔹 5. Загружаем данные рейтинга (ОДИН РАЗ!)
    const db = getObj('groupRating')[key] || {};
    
    // 🔹 6. Фильтруем студентов
    let users = window.cachedUsers?.length ? window.cachedUsers : getDB('users');
    let students = users.filter(u => 
        u.role === 'student' && 
        (u.group === group || (u.group_id && window.cachedGroups?.find(g => g.name === group)?.id == u.group_id))
    );
    
    // 🔹 7. Сортируем по суммарному рейтингу (убывание)
    students.sort((a, b) => {
        const totalA = db[a.id]?.total ?? 50;
        const totalB = db[b.id]?.total ?? 50;
        return totalB - totalA;
    });
    
    // 🔹 8. Отрисовка
    tb.innerHTML = '';
    
    if (!students.length) {
        tb.innerHTML = '<tr><td colspan="6" style="text-align:center;color:#666">В группе нет студентов</td></tr>';
        return;
    }
    
    students.forEach((s, i) => {
        const r = db[s.id] || { base: 50, bonus: 0, penalty: 0, total: 50 };
        const medal = i === 0 ? '🥇' : i === 1 ? '🥈' : i === 2 ? '🥉' : `<span style="color:#666">${i + 1}</span>`;
        
        tb.innerHTML += `
            <tr>
                <td style="font-size:1.2rem">${medal}</td>
                <td><b>${s.fio || '-'}</b></td>
                <td>${r.base}</td>
                <td style="color:#27ae60;font-weight:bold">+${r.bonus}</td>
                <td style="color:#e74c3c;font-weight:bold">−${r.penalty}</td>
                <td style="font-size:1.1rem;font-weight:bold;color:#2c3e50">${r.total}</td>
            </tr>
        `;
    });
}

// 🔹 Обработчик кнопки "Применить" (для добавления событий) — теперь вызывает загрузку данных
window.addGroupRatingEvent = function() {
    const group = document.getElementById('gr-group-select')?.value;
    const period = document.getElementById('gr-period')?.value || 'month';
    const periodValue = document.getElementById('gr-month')?.value;
    const sid = document.getElementById('gr-student-select')?.value;
    const pts = parseInt(document.getElementById('gr-event-type')?.value);
    
    if (!group || !sid) return showToast(' Выберите группу и студента', 'warning');
    
    // 🔹 Формируем ключ с учётом периода
    const key = `${group}_${period}_${periodValue}`;
    
    const db = getObj('groupRating');
    if (!db[key]) db[key] = {};
    if (!db[key][sid]) db[key][sid] = { base: 50, bonus: 0, penalty: 0, total: 50 };
    
    if (pts > 0) db[key][sid].bonus += pts;
    else db[key][sid].penalty += Math.abs(pts);
    
    db[key][sid].total = db[key][sid].base + db[key][sid].bonus - db[key][sid].penalty;
    setObj('groupRating', db);
    
    showToast(' Рейтинг обновлён', 'success');
    loadGroupRatingData(); // перезагружаем таблицу
};

// === УЧЕБНАЯ ПРОГРАММА ===
// === УЧЕБНАЯ ПРОГРАММА (ИСПРАВЛЕНО: фильтры + автозагрузка) ===
// === УЧЕБНАЯ ПРОГРАММА (ИСПРАВЛЕНО: безопасная фильтрация) ===
async function loadCurriculum() {
    const tbody = document.getElementById('curr-body');
    if (!tbody) return;
    
    // 🔹 Сразу показываем загрузку
    tbody.innerHTML = '<tr><td colspan="6" style="text-align:center">Загрузка...</td></tr>';
    
    try {
        // 1. Загружаем все данные
        let rows = await apiFetch('/teacher/curriculum');
        console.log(` Загружено записей КТП: ${rows.length}`);
        
        // 2. Заполняем фильтры ТОЛЬКО если они пустые
        const gs = document.getElementById('curr-group');
        const ss = document.getElementById('curr-subject');
        
        if (gs && gs.options.length <= 1) {
            const groups = window.cachedGroups?.length ? window.cachedGroups : await apiFetch('/groups');
            gs.innerHTML = '<option value="">Все группы</option>' + 
                groups.map(g => `<option value="${g.name}">${g.name}</option>`).join('');
        }
        if (ss && ss.options.length <= 1) {
            ss.innerHTML = '<option value="">Все предметы</option>' + 
                CONFIG.SUBJECTS.map(s => `<option value="${s}">${s}</option>`).join('');
        }
        
        // 🔹 3. Читаем значения ПРЯМО СЕЙЧАС (при каждом вызове)
        const selectedGroup = gs?.value?.trim() || '';
        const selectedSubject = ss?.value?.trim() || '';
        console.log(' Фильтры:', { group: selectedGroup, subject: selectedSubject });
        
        // 🔹 4. Применяем фильтрацию
        if (selectedGroup) {
            rows = rows.filter(r => r.group_name?.trim() === selectedGroup);
        }
        if (selectedSubject) {
            rows = rows.filter(r => r.subject?.trim() === selectedSubject);
        }
        
        console.log(` После фильтра осталось: ${rows.length}`);
        
        // 🔹 5. Отрисовка
        if (!rows.length) {
            tbody.innerHTML = '<tr><td colspan="6" style="text-align:center;color:#666">Нет данных для выбранных фильтров</td></tr>';
            return;
        }
        
        tbody.innerHTML = rows.map(r => `
            <tr>
                <td>${r.week_num}</td>
                <td><b>${r.subject}</b> <small style="color:#666">(${r.group_name})</small></td>
                <td>${r.topic}</td>
                <td>${r.hours}ч</td>
                <td>${r.final_grade || '—'}</td>
                <td>${currentUser.role === 'methodist' ? '<button class="btn-small btn-outline">редакт.</button>' : ''}</td>
            </tr>
        `).join('');
        
    } catch (err) {
        console.error('❌ Ошибка загрузки КТП:', err);
        tbody.innerHTML = '<tr><td colspan="6" style="color:red;text-align:center"> Не удалось загрузить данные</td></tr>';
    }
}
// 🔹 Инициализация фильтров учебной программы
// 🔹 Инициализация фильтров учебной программы (НАДЁЖНАЯ ВЕРСИЯ)
function initCurriculumFilters() {
    const gs = document.getElementById('curr-group');
    const ss = document.getElementById('curr-subject');
    
    // Используем прямое присваивание onchange (гарантированно перезаписывает старые обработчики)
    if (gs) gs.onchange = function() {
        console.log(' Выбрана группа:', this.value);
        loadCurriculum();
    };
    
    if (ss) ss.onchange = function() {
        console.log(' Выбран предмет:', this.value);
        loadCurriculum();
    };
}

// === УЧЕБНЫЙ ПЛАН (ОБНОВЛЕНО: добавлено скачивание) ===
// 🔹 КНОПКА "ЗАГРУЗИТЬ" (ОТКРЫВАЕТ ВЫБОР ФАЙЛА)
window.uploadAcademicPlan = function() {
    if (currentUser?.role !== 'methodist') return showToast(' Загрузка доступна только методисту', 'warning');
    
    let input = document.getElementById('plan-file-input');
    if (!input) {
        input = document.createElement('input');
        input.type = 'file';
        input.id = 'plan-file-input';
        input.accept = '.pdf,.doc,.docx,application/pdf,application/msword,application/vnd.openxmlformats-officedocument.wordprocessingml.document';
        input.style.display = 'none';
        document.body.appendChild(input);
        input.addEventListener('change', handlePlanFileUpload);
    }
    input.value = '';
    input.click();
};

// 🔹 ОБРАБОТКА ВЫБРАННОГО ФАЙЛА
async function handlePlanFileUpload(e) {
    const file = e.target.files[0];
    if (!file) return;
    
    if (file.size > 10 * 1024 * 1024) return showToast(' Файл > 10МБ', 'warning');
    const title = prompt('Введите название документа:', file.name.replace(/\.[^/.]+$/, ""));
    if (!title?.trim()) return showToast(' Загрузка отменена', 'info');

    showToast(' Чтение файла...', 'info');
    const reader = new FileReader();
    reader.onload = async () => {
        try {
            await apiFetch('/academic-plans', {
                method: 'POST',
                body: JSON.stringify({ title: title.trim(), file_data: reader.result })
            });
            showToast(' Учебный план загружен', 'success');
            loadAcademicPlan();
        } catch (err) { showToast(err.message || 'Ошибка загрузки', 'error'); }
    };
    reader.readAsDataURL(file);
}

// 🔹 СПИСОК УЧЕБНЫХ ПЛАНОВ (С КНОПКОЙ СКАЧИВАНИЯ)
async function loadAcademicPlan() {
    const tbody = document.getElementById('plan-body');
    const uploadBtn = document.getElementById('btn-upload-plan');
    
    // 🔹 Скрываем кнопку для всех, кроме методиста
    if (uploadBtn) {
        uploadBtn.classList.toggle('hidden', currentUser?.role !== 'methodist');
    }

    if (!tbody) return;
    try {
        const rows = await apiFetch('/academic-plans');
        tbody.innerHTML = rows.length ? rows.map(r => `
            <tr>
                <td>${new Date(r.created_at).toLocaleDateString()}</td>
                <td>${r.title}</td>
                <td>
                    <button class="btn-small btn-outline" onclick="downloadAcademicPlan(${r.id})" title="Скачать"> Скачать</button>
                </td>
            </tr>
        `).join('') : '<tr><td colspan="3" style="text-align:center">Нет документов</td></tr>';
    } catch {
        tbody.innerHTML = '<tr><td colspan="3" style="text-align:center">Нет документов</td></tr>';
    }
}

// 🔹 СКАЧИВАНИЕ ФАЙЛА
window.downloadAcademicPlan = async function(id) {
    try {
        const { file_data, title } = await apiFetch(`/academic-plans/${id}/file`);
        if (!file_data) return showToast(' Файл не найден', 'warning');
        
        const href = file_data.startsWith('data:') ? file_data : `data:application/octet-stream;base64,${file_data}`;
        const link = document.createElement('a');
        link.href = href;
        link.download = title || 'учебный_план';
        document.body.appendChild(link);
        link.click();
        document.body.removeChild(link);
        showToast(' Загрузка началась', 'success');
    } catch (e) {
        showToast(' Ошибка: ' + e.message, 'error');
    }
};

// 🔹 Функция скачивания учебного плана
window.downloadAcademicPlan = async function(id, title) {
    try {
        const { file_data, title: fileName } = await apiFetch(`/academic-plans/${id}/file`);
        if (!file_data) return showToast(' Файл не найден или повреждён', 'warning');

        // Формируем корректный data URL, если сервер вернул "чистый" base64
        const href = file_data.startsWith('data:') ? file_data : `data:application/octet-stream;base64,${file_data}`;

        const link = document.createElement('a');
        link.href = href;
        link.download = title || fileName || 'учебный_план';
        document.body.appendChild(link);
        link.click();
        document.body.removeChild(link);
        showToast(' Загрузка началась', 'success');
    } catch (e) {
        showToast(' Ошибка скачивания: ' + e.message, 'error');
    }
};

// 🔹 Глобальная переменная для хранения списка пользователей
window.cachedAdminUsers = [];

// === АДМИН: ЗАГРУЗКА ПОЛЬЗОВАТЕЛЕЙ (С КЭШИРОВАНИЕМ) ===
async function loadStaff() {
    const tbody = document.getElementById('staff-body');
    if (!tbody) return;

    // Если данные уже загружены, просто показываем всех
    if (window.cachedAdminUsers.length > 0) {
        filterUsers('all');
        return;
    }

    tbody.innerHTML = '<tr><td colspan="3" style="text-align:center;padding:20px;"> Загрузка базы пользователей...</td></tr>';

    try {
        // Загружаем с сервера только один раз
        const users = await apiFetch('/admin/users');
        window.cachedAdminUsers = users; // Сохраняем в кэш
        filterUsers('all'); // Рендерим всех
    } catch (e) {
        console.error('Ошибка загрузки:', e);
        tbody.innerHTML = '<tr><td colspan="3" style="text-align:center;color:red"> Ошибка загрузки данных</td></tr>';
    }
}

// === ФИЛЬТРАЦИЯ И РЕНДЕР (МГНОВЕННОЕ ПЕРЕКЛЮЧЕНИЕ) ===
window.filterUsers = function(role) {
    // 1. Обновляем визуальное состояние кнопок
    document.querySelectorAll('.role-filter-btn').forEach(btn => {
        if (btn.dataset.role === role) {
            btn.classList.remove('btn-outline');
            btn.classList.add('btn-primary');
        } else {
            btn.classList.remove('btn-primary');
            btn.classList.add('btn-outline');
        }
    });

    // 2. Фильтруем массив из кэша
    let filtered = window.cachedAdminUsers;
    if (role !== 'all') {
        filtered = window.cachedAdminUsers.filter(u => {
            // Группируем "Администрацию" (admin + sysadmin)
            if (role === 'admin') return u.role === 'admin' || u.role === 'sysadmin';
            // Группируем "Руководство" (director + deputy)
            if (role === 'director') return u.role === 'director' || u.role === 'deputy';
            // Остальные роли ищем точно
            return u.role === role;
        });
    }

    // 3. Отрисовка таблицы
    renderUserTable(filtered);
};

// === ФУНКЦИЯ ОТРИСОВКИ (ВЫНЕСЕНА ОТДЕЛЬНО) ===

function renderUserTable(users) {
  const tbody = document.getElementById('staff-body');
  if (!tbody) return;
  
  if (users.length === 0) {
    tbody.innerHTML = '<tr><td colspan="3" style="text-align:center;color:#666;padding:20px;">Пользователи не найдены</td></tr>';
    return;
  }

  // Цвета для бейджей ролей
  const roleColors = {
    student: 'background:#e3f2fd;color:#1565c0;',
    teacher: 'background:#e8f5e9;color:#2e7d32;',
    methodist: 'background:#fff3e0;color:#ef6c00;',
    deputy: 'background:#f3e5f5;color:#7b1fa2;',
    director: 'background:#ffebee;color:#c62828;',
    admin: 'background:#eceff1;color:#37474f;',
    sysadmin: 'background:#212121;color:#ffffff;'
  };

  tbody.innerHTML = users.map(r => `
    <tr>
      <td><b>${r.fio}</b></td>
      <td><span class="badge" style="${roleColors[r.role] || ''}">${r.role}</span></td>
      <td>
        <button class="btn-small btn-outline" onclick="openPasswordModal(${r.id}, '${r.fio.replace(/'/g, "\\'")}')" style="margin-right:5px;"> Пароль</button>
        ${r.role === 'student' 
          // 🔹 ИЗМЕНЕНИЕ ЗДЕСЬ: btn-outline заменен на btn-danger
          ? `<button class="btn-small btn-danger" onclick="expelFromGroup(${r.id})" title="Отчислить"> Отчислить</button>` 
          : `<button class="btn-small btn-danger" onclick="removeStaff(${r.id})"> Удалить</button>`}
      </td>
    </tr>
  `).join('');
}

// === ДИСЦИПЛИНЫ (ОБНОВЛЕНО: добавлена кнопка удаления) ===
async function loadSubjects() {
    const tbody = document.getElementById('subj-body');
    if (!tbody) return;
    try {
        const rows = await apiFetch('/admin/subjects');
        tbody.innerHTML = rows.map(r => `
            <tr>
                <td id="subj-name-${r.id}">${r.name}</td>
                <td>
                    <button class="btn-small btn-outline" onclick="editSubject(${r.id})" title="Редактировать" style="margin-right:6px;">Редактировать</button>
                    <button class="btn-small btn-danger" onclick="deleteSubject(${r.id}, '${r.name.replace(/'/g, "\\'")}')" title="Удалить">Удалить</button>
                </td>
            </tr>
        `).join('');
    } catch (err) {
        // Фоллбэк, если сервер недоступен (для демо)
        tbody.innerHTML = CONFIG.SUBJECTS.map((s, i) => `
            <tr>
                <td>${s}</td>
                <td>
                    <button class="btn-small btn-outline" onclick="editSubject('${s}')" style="margin-right:6px;">Редактировать</button>
                    <button class="btn-small btn-danger" onclick="deleteSubject('${s}', '${s.replace(/'/g, "\\'")}')" style="margin-right:6px;">Удалить</button>
                </td>
            </tr>
        `).join('');
    }
}

// 🔹 УДАЛЕНИЕ ДИСЦИПЛИНЫ
window.deleteSubject = async function(id, name) {
    if (!confirm(` Удалить дисциплину «${name}»?\nЭто действие нельзя отменить.`)) return;
    try {
        await apiFetch(`/admin/subjects/${id}`, { method: 'DELETE' });
        showToast(' Дисциплина удалена', 'success');
        loadSubjects(); // Мгновенно обновляем таблицу
    } catch (e) {
        showToast(e.message || 'Ошибка удаления', 'error');
    }
};



// 🔹 Открытие модалки смены пароля
window.openPasswordModal = function(id, fio) {
  window._pwdUserId = id; // Временное хранение ID
  document.getElementById('pwd-user-fio').textContent = `Пользователь: ${fio}`;
  document.getElementById('new-password').value = '';
  document.getElementById('confirm-password').value = '';
  document.getElementById('password-modal').classList.add('active');
};

// 🔹 Закрытие модалки
window.closePasswordModal = function() {
  document.getElementById('password-modal').classList.remove('active');
  window._pwdUserId = null;
};

// 🔹 Отправка нового пароля на сервер
window.submitPasswordChange = async function() {
  const pass = document.getElementById('new-password').value.trim();
  const confirm = document.getElementById('confirm-password').value.trim();
  const id = window._pwdUserId;

  if (!pass || pass.length < 4) return showToast(' Пароль минимум 4 символа', 'warning');
  if (pass !== confirm) return showToast(' Пароли не совпадают', 'error');

  try {
    await apiFetch(`/admin/users/${id}/password`, {
      method: 'PUT',
      body: JSON.stringify({ password: pass })
    });
    showToast(' Пароль успешно изменён', 'success');
    closePasswordModal();
  } catch (e) {
    showToast(e.message || 'Ошибка смены пароля', 'error');
  }
};
// === КЛАССНОЕ РУКОВОДСТВО ===
// === КЛАССНОЕ РУКОВОДСТВО (ИСПРАВЛЕНО: вывод названий вместо ID) ===
function renderClassGroups() {
    const l = document.getElementById('class-groups-list');
    // 🔹 Преобразуем ID в названия
    const names = getGroupNamesByIds(currentUser.classGroups);
    
    l.innerHTML = names.map((name, i) => `
        <div class="class-group-item">
            <span>${name}</span>
            <button class="btn-danger btn-small" onclick="removeClassGroup(${i})">✕</button>
        </div>
    `).join('') || '<p style="color:gray">Не назначено</p>';
}

// ==================== ВСПОМОГАТЕЛЬНЫЕ ФУНКЦИИ ====================
function isDateInPeriod(dateStr, period) {
    const d = new Date(dateStr), now = new Date();
    if (period === 'week') { const w = new Date(); w.setDate(now.getDate() - 7); return d >= w; }
    if (period === 'month') return d.getMonth() === now.getMonth() && d.getFullYear() === now.getFullYear();
    if (period === 'year') return d.getFullYear() === now.getFullYear();
    if (period === 'semester') {
        const m = d.getMonth(), nm = now.getMonth();
        const isFall = m >= 8 || m === 0, isSpring = m >= 1 && m <= 6;
        const nowFall = nm >= 8 || nm === 0, nowSpring = nm >= 1 && nm <= 6;
        return (nowFall && isFall) || (nowSpring && isSpring);
    }
    return true;
}

function loadTheme() {
    const t = localStorage.getItem('mksipt_theme') || 'default';
    document.body.setAttribute('data-theme', t);
    const e = document.getElementById('app-theme');
    if (e) e.value = t;
}

function showToast(m, t = 'success') {
    const d = document.createElement('div');
    d.textContent = m;
    d.style.cssText = `position:fixed;bottom:20px;right:20px;padding:15px 25px;border-radius:8px;color:#fff;z-index:3000;animation:fadeIn .3s;background:${t === 'error' ? '#e74c3c' : t === 'warning' ? '#f39c12' : '#27ae60'};`;
    document.body.appendChild(d);
    setTimeout(() => d.remove(), 3000);
}
// ==================== РЕДАКТИРОВАНИЕ ГРУППЫ ====================
// Должно быть именно так:
// Открытие
async function openEditGroupModal(groupName) {
    console.log(' Открываем модалку для:', groupName);
    try {
        let group = window.cachedGroups.find(g => g.name === groupName);
        if(!group) {
            window.cachedGroups = await apiFetch('/groups');
            group = window.cachedGroups.find(g => g.name === groupName);
        }
        if(!group) return showToast('Группа не найдена', 'error');

        document.getElementById('edit-group-old-name').value = group.name;
        document.getElementById('edit-group-name').value = group.name;
        document.getElementById('edit-group-specialty').value = group.specialty || '';
        document.getElementById('edit-group-course').value = group.course || 1;

        const students = await apiFetch(`/groups/${group.name}/students`);
        const listEl = document.getElementById('edit-group-students-list');
        listEl.innerHTML = students.length ? students.map(s => `
            <div class="student-row">
                <span>${s.fio}<small>(Курс ${s.course})</small></span>
                <button class="btn btn-danger" onclick="expelStudent(${s.id}, '${s.fio.replace(/'/g, "\\'")}')">Отчислить</button>
            </div>
        `).join('') : '<div style="padding:15px;text-align:center;color:#888;">Студентов нет</div>';

        document.getElementById('edit-group-modal').classList.add('active');
    } catch(e) {
        console.error(' Ошибка открытия:', e);
        showToast('Ошибка: ' + e.message, 'error');
    }
}

// Закрытие
window.closeEditGroupModal = function() {
    document.getElementById('edit-group-modal').classList.remove('active');
};

window.saveGroupChanges = async function() {
    const oldName = document.getElementById('edit-group-old-name').value;
    const name = document.getElementById('edit-group-name').value.trim();
    const specialty = document.getElementById('edit-group-specialty').value.trim();
    const course = document.getElementById('edit-group-course').value;

    if (!name) return showToast(' Введите название группы', 'warning');

    try {
        await apiFetch(`/groups/${oldName}`, {
            method: 'PUT',
            body: JSON.stringify({ name, specialty, course })
        });
        showToast(' Данные группы обновлены', 'success');
        window.closeEditGroupModal();
        loadGroupsGrid(); // Обновляем сетку с новыми данными
    } catch (err) {
        showToast(err.message || 'Ошибка сохранения', 'error');
    }
};

window.expelStudent = async function(studentId, fio) {
    if (!confirm(` Отчислить студента ${fio} из группы?\nЕго аккаунт сохранится, но привязка к группе будет удалена.`)) return;
    try {
        await apiFetch(`/users/${studentId}/expel`, { method: 'PUT' });
        showToast(` бе ${fio} отчислен`, 'success');
        // Обновляем список в модалке без перезагрузки всей сетки
        const oldName = document.getElementById('edit-group-old-name').value;
        openEditGroupModal(oldName);
    } catch (err) {
        showToast(err.message || 'Ошибка отчисления', 'error');
    }
};
// ==================== ЖУРНАЛ ПРЕПОДАВАТЕЛЯ ====================


// 🔹 Отслеживание изменений (визуальная подсветка)


// 🔹 Массовое сохранение всех записей (одна кнопка)


 
// Заполнение выпадающих списков журнала


// ==================== ЭКСПОРТ В EXCEL ====================
window.exportToExcel = function(tableId, filename) {
    const table = document.getElementById(tableId);
    if (!table) return showToast(' Таблица не найдена', 'warning');
    
    try {
        // 🔹 Создаём копию таблицы для экспорта
        const exportTable = table.cloneNode(true);
        const tbody = exportTable.querySelector('tbody');
        
        // 🔹 Заменяем input/select на их ТЕКУЩИЕ значения
        tbody.querySelectorAll('tr').forEach(row => {
            // Явка (select)
            const attSelect = row.querySelector('select[id^="att-"]');
            if (attSelect) {
                const attCell = attSelect.closest('td');
                const statusText = {
                    'present': ' Присутствует',
                    'late': ' Опоздание', 
                    'absent': ' Отсутствует',
                    'sick': ' По болезни'
                }[attSelect.value] || attSelect.value;
                attCell.innerHTML = `<strong>${statusText}</strong>`;
            }
            
            // Оценка (input)
            const gradeInput = row.querySelector('input[id^="grade-"]');
            if (gradeInput) {
                const gradeCell = gradeInput.closest('td');
                gradeCell.innerHTML = gradeInput.value ? 
                    `<strong style="color:${parseInt(gradeInput.value)>=4?'green':'black'}">${gradeInput.value}</strong>` : '-';
            }
            
            // Убираем кнопку сохранения из экспорта
            const actionCell = row.querySelector('td:last-child');
            if (actionCell && actionCell.querySelector('button')) {
                actionCell.innerHTML = '';
            }
        });
        
        // 🔹 Формируем книгу Excel
        const wb = XLSX.utils.table_to_book(exportTable, {sheet: "Журнал"});
        
        // 🔹 Добавляем метаданные в первую строку
        const ws = wb.Sheets["Журнал"];
        const dateStr = new Date().toLocaleDateString('ru-RU');
        const topic = document.getElementById('journal-topic')?.value || 'Без темы';
        XLSX.utils.sheet_add_aoa(ws, [[`Журнал МКСиПТ | Дата: ${dateStr} | Тема: ${topic}`]], {origin: "A0"});
        
        // 🔹 Скачиваем файл
        XLSX.writeFile(wb, `Журнал_${filename}_${dateStr.replace(/\./g,'-')}.xlsx`);
        showToast(' Файл экспортирован', 'success');
        
    } catch (e) { 
        console.error('Excel export error:', e);
        showToast('Ошибка экспорта: ' + e.message, 'error'); 
    }
};
// Вызываем инициализацию при переключении на вкладку журнала
const originalSwitchTab = window.switchTab;
window.switchTab = function(id) {
    originalSwitchTab(id);

};
// ==================== ЖУРНАЛ: ЧИСТЫЙ РАБОЧИЙ КОД ====================

// 🔹 Инициализация фильтров журнала
async function initJournalFilters() {
    const gSelect = document.getElementById('journal-group');
    const sSelect = document.getElementById('journal-subject');
    if (!gSelect || !sSelect) return;

    // Предметы
    if (sSelect.options.length <= 1) {
        sSelect.innerHTML = '<option disabled selected>Предмет</option>' + 
            CONFIG.SUBJECTS.map(s => `<option value="${s}">${s}</option>`).join('');
    }

    // Группы
    if (gSelect.options.length <= 1) {
        try {
            if (!window.cachedGroups || window.cachedGroups.length === 0) {
                window.cachedGroups = await apiFetch('/groups');
            }
            let groups = window.cachedGroups;
            if (currentUser?.role === 'teacher') {
                const allowed = new Set([...(currentUser.teachingGroups||[]), ...(currentUser.classGroups||[])]);
                groups = groups.filter(g => allowed.has(g.id)); // 🔹 Сравниваем по ID (число)
            }
            gSelect.innerHTML = '<option disabled selected>Группа</option>' + 
                groups.filter(g => g?.name).map(g => `<option value="${g.id}">${g.name}</option>`).join('');
        } catch (e) {
            gSelect.innerHTML = '<option disabled selected>Ошибка</option>';
        }
    }

    // Загрузка тем КТП
    const loadTopics = async () => {
        const gid = gSelect.value, sub = sSelect.value;
        const tSelect = document.getElementById('journal-topic-select');
        if (!tSelect) return;
        
        if (!gid || gid === 'Группа' || !sub || sub === 'Предмет') {
            tSelect.innerHTML = '<option value="">-- Выберите группу и предмет --</option>';
            return;
        }
        tSelect.innerHTML = '<option value="">Загрузка...</option>';
        try {
            const topics = await apiFetch(`/curriculum/topics?group_id=${gid}&subject=${encodeURIComponent(sub)}`);
            tSelect.innerHTML = !topics?.length ? 
                '<option value="">Нет тем в КТП</option>' : 
                '<option value="">-- Выберите тему из КТП --</option>' + 
                topics.map(t => `<option value="${t.topic}">${t.week_num} нед. | ${t.topic}</option>`).join('');
        } catch { 
            tSelect.innerHTML = '<option value="">Ошибка</option>'; 
        }
    };
    
    gSelect.onchange = loadTopics;
    sSelect.onchange = loadTopics;
}

// 🔹 Загрузка журнала (ИСПРАВЛЕНО: порядок объявления переменных)
async function loadJournal() {
    console.log(' loadJournal запущена');
    
    // 1. Сначала инициализируем фильтры
    await initJournalFilters();
    
    // 2. 🔹 ОБЪЯВЛЯЕМ переменные ДО использования
    const groupId = document.getElementById('journal-group').value;
    const subject = document.getElementById('journal-subject').value;
    const date = document.getElementById('journal-date').value;
    const topic = document.getElementById('journal-topic').value.trim();
    const tbody = document.getElementById('journal-body');

    // 3. Валидация
    if (!groupId || groupId === 'Группа' || !subject || subject === 'Предмет' || !date) {
        tbody.innerHTML = '<tr><td colspan="4" style="text-align:center;color:#666;padding:20px;">Выберите группу, предмет и дату</td></tr>';
        return;
    }

    tbody.innerHTML = '<tr><td colspan="4" style="text-align:center">Загрузка...</td></tr>';
    
    try {
        // 4. 🔹 Формируем запрос с защитой от пустого topic
        const params = new URLSearchParams({
            group_id: groupId,
            subject: subject,
            date: date
        });
        if (topic && topic !== '') params.append('topic', topic);
        
        // 5. Загружаем данные
        const [students, entries] = await Promise.all([
            apiFetch(`/journal/students/${groupId}`),
            apiFetch(`/journal?${params.toString()}`)
        ]);

        const entryMap = {};
        entries.forEach(e => { if (e?.student_id) entryMap[e.student_id] = e; });
        tbody.innerHTML = '';
        
        // Автозаполнение темы
        const topicInput = document.getElementById('journal-topic');
        if (topicInput && entries.length && entries[0]?.topic) {
            topicInput.value = entries[0].topic;
        }

        if (!students?.length) {
            tbody.innerHTML = '<tr><td colspan="4" style="text-align:center">Нет студентов</td></tr>';
            return;
        }

        // 6. Рендерим таблицу (БЕЗ кнопок у студентов)
        students.forEach(s => {
            if (!s?.id) return; // защита от битых данных
            const entry = entryMap[s.id] || {};
            tbody.innerHTML += `
                <tr id="row-${s.id}">
                    <td>${s.fio || ''}</td>
                    <td>
                        <select id="att-${s.id}" style="padding:6px;border-radius:4px;border:1px solid #ccc" onchange="markRowChanged(${s.id})">
                            <option value="present" ${entry.attendance==='present'?'selected':''}> Присутствует</option>
                            <option value="late" ${entry.attendance==='late'?'selected':''}> Опоздание</option>
                            <option value="absent" ${entry.attendance==='absent'?'selected':''}> Отсутствует</option>
                            <option value="sick" ${entry.attendance==='sick'?'selected':''}> По болезни</option>
                        </select>
                    </td>
                    <td><input type="text" id="grade-${s.id}" value="${entry.grade||''}" style="width:70px;padding:6px;border:1px solid #ccc;border-radius:4px;" placeholder="-" oninput="markRowChanged(${s.id})"></td>
                    <td><span id="status-${s.id}" style="color:#888;font-size:0.85rem">—</span></td>
                </tr>`;
        });
        console.log(` Загружено ${students.length} студентов`);
    } catch (e) {
        console.error(' Ошибка loadJournal:', e);
        tbody.innerHTML = `<tr><td colspan="4" style="color:red;text-align:center">${e.message}</td></tr>`;
    }
}

// 🔹 Подсветка изменений
window.markRowChanged = function(studentId) {
    const row = document.getElementById(`row-${studentId}`);
    const status = document.getElementById(`status-${studentId}`);
    if (row && status) {
        row.style.background = '#fff9e6';
        status.innerHTML = ' изменено';
        status.style.color = '#d69e2e';
    }
};

// 🔹 Массовое сохранение
window.saveAllJournalEntries = async function() {
    const topic = document.getElementById('journal-topic')?.value?.trim() || '';
    const lesson = parseInt(document.getElementById('journal-lesson')?.value) || 1;
    const groupId = document.getElementById('journal-group')?.value;
    const subject = document.getElementById('journal-subject')?.value;
    const date = document.getElementById('journal-date')?.value;

    if (!topic) return showToast(' Введите тему', 'warning');
    if (!groupId || groupId === 'Группа') return showToast(' Выберите группу', 'warning');
    if (!subject || subject === 'Предмет') return showToast(' Выберите предмет', 'warning');

    const rows = document.querySelectorAll('#journal-body tr[id^="row-"]');
    if (!rows || rows.length === 0) return showToast(' Сначала нажмите "Загрузить"', 'warning');

    showToast(' Сохранение...', 'info');
    let saved = 0, errors = 0;

    const promises = Array.from(rows).map(async row => {
        const sid = parseInt(row.id.replace('row-', ''));
        const att = document.getElementById(`att-${sid}`)?.value || 'present';
        const grade = document.getElementById(`grade-${sid}`)?.value?.trim() || '';
        const st = document.getElementById(`status-${sid}`);

        try {
            await apiFetch('/journal', {
                method: 'POST',
                body: JSON.stringify({ date, lesson_num: lesson, topic, group_id: groupId, subject, student_id: sid, attendance: att, grade })
            });
            if (st) { st.innerHTML = 'да'; st.style.color = 'green'; }
            row.style.background = '';
            saved++;
        } catch (e) {
            if (st) { st.innerHTML = 'нет'; st.style.color = 'red'; }
            errors++;
        }
    });

    await Promise.all(promises);
    showToast(errors === 0 ? ` Все ${saved} записи сохранены` : `да ${saved} | нет ${errors}`, errors ? 'warning' : 'success');
    setTimeout(() => loadJournal(), 800);
};

// ==================== СОЗДАНИЕ ГРУППЫ (АДМИН) ====================
window.showCreateGroupModal = function() {
    if (!currentUser || (currentUser.role !== 'admin' && currentUser.role !== 'sysadmin')) {
        return showToast(' Доступно только администраторам', 'warning');
    }
    // Очистка полей
    document.getElementById('new-group-name').value = '';
    document.getElementById('new-group-specialty').value = '';
    document.getElementById('new-group-course').value = '1';
    document.getElementById('create-group-modal').classList.add('active');
};

window.closeCreateGroupModal = function() {
    document.getElementById('create-group-modal').classList.remove('active');
};

window.createGroup = async function(e) {
    if (e) e.preventDefault();
    
    const name = document.getElementById('new-group-name').value.trim();
    const specialty = document.getElementById('new-group-specialty').value.trim();
    const course = document.getElementById('new-group-course').value;

    if (!name) return showToast(' Введите название группы', 'warning');

    try {
        await apiFetch('/admin/groups', {
            method: 'POST',
            body: JSON.stringify({ name, specialty, course: parseInt(course) })
        });
        showToast(' Группа успешно создана', 'success');
        closeCreateGroupModal();
        loadGroupsGrid(); // Мгновенно обновляем сетку групп
    } catch (err) {
        showToast(err.message || 'Ошибка создания группы', 'error');
    }
    return false; // Предотвращаем стандартную отправку формы
};

// 🔹 Отчисление студента (сброс группы)
window.expelFromGroup = async function(id) {
  const fio = prompt('Введите ФИО студента для подтверждения отчисления:');
  if (!fio) return;
  
  try {
    await apiFetch(`/users/${id}/expel`, { method: 'PUT' });
    showToast(' Студент отчислен из группы', 'success');
    loadStaff(); // Обновляем список
  } catch (e) {
    showToast(e.message || 'Ошибка отчисления', 'error');
  }
};

// 🔹 Открытие модалки добавления пользователя
window.openAddUserModal = async function() {
  // Очистка полей
  document.getElementById('new-user-fio').value = '';
  document.getElementById('new-user-pass').value = '';
  document.getElementById('new-user-pass-confirm').value = '';
  document.getElementById('new-user-role').value = 'student';

  // Загрузка списка групп в селект
  const groupSelect = document.getElementById('new-user-group');
  if (groupSelect.options.length <= 1) {
    try {
      const groups = await apiFetch('/groups');
      groupSelect.innerHTML = '<option value="">-- Выберите группу --</option>' +
        groups.map(g => `<option value="${g.name}">${g.name}</option>`).join('');
    } catch {
      groupSelect.innerHTML = '<option value=""> Ошибка загрузки</option>';
    }
  }
  
  toggleNewUserGroup(); // Показать/скрыть поле группы
  document.getElementById('add-user-modal').classList.add('active');
};

// 🔹 Закрытие модалки
window.closeAddUserModal = function() {
  document.getElementById('add-user-modal').classList.remove('active');
};

// 🔹 Показать поле группы только для студентов
window.toggleNewUserGroup = function() {
  const role = document.getElementById('new-user-role').value;
  document.getElementById('new-user-group-row').style.display = role === 'student' ? 'block' : 'none';
};

// 🔹 Отправка формы на сервер
window.submitNewUser = async function() {
  const fio = document.getElementById('new-user-fio').value.trim();
  const role = document.getElementById('new-user-role').value;
  const groupName = document.getElementById('new-user-group').value;
  const pass = document.getElementById('new-user-pass').value;
  const passConfirm = document.getElementById('new-user-pass-confirm').value;

  // Валидация
  if (!fio) return showToast(' Введите ФИО', 'warning');
  if (!pass || pass.length < 4) return showToast(' Пароль минимум 4 символа', 'warning');
  if (pass !== passConfirm) return showToast(' Пароли не совпадают', 'error');
  if (role === 'student' && !groupName) return showToast(' Выберите группу для студента', 'warning');

  try {
    await apiFetch('/admin/users', {
      method: 'POST',
      body: JSON.stringify({
        fio, password: pass, role,
        group_name: role === 'student' ? groupName : null
      })
    });
    
    showToast(' Пользователь успешно создан', 'success');
    closeAddUserModal();
    
    // Сбрасываем кэш и перезагружаем таблицу пользователей
    window.cachedAdminUsers = [];
    loadStaff();
  } catch (e) {
    showToast(e.message || 'Ошибка создания', 'error');
  }
};

// 🔹 Экспорт в Excel
window.exportToExcel = function(tableId, filename) {
    const table = document.getElementById(tableId);
    if (!table) return showToast(' Таблица не найдена', 'warning');
    try {
        const wb = XLSX.utils.table_to_book(table, {sheet: "Журнал"});
        XLSX.writeFile(wb, `${filename}_${new Date().toLocaleDateString('ru-RU')}.xlsx`);
        showToast(' Файл экспортирован', 'success');
    } catch (e) { showToast('Ошибка: ' + e.message, 'error'); }
};

// ==================== ГЛОБАЛЬНЫЙ ЭКСПОРТ ФУНКЦИЙ ====================
// Все функции, которые вызываются из HTML через onclick, должны быть в window

window.openGroupModal = openGroupModal;
window.closeGroupModal = closeGroupModal;
window.openEditGroupModal = openEditGroupModal;
window.closeEditGroupModal = closeEditGroupModal;
window.saveGroupChanges = saveGroupChanges;
window.expelStudent = expelStudent;

// Куратор
window.openCuratorModal = async function(groupName) {
    const modal = document.getElementById('curator-modal');
    if (!modal) return showToast('Ошибка: модальное окно не найдено', 'error');
    
    document.getElementById('curator-modal-group-name').textContent = groupName;
    document.getElementById('curator-select').innerHTML = '<option value="">Загрузка...</option>';
    document.getElementById('curator-current-info').textContent = '';
    modal.classList.add('active');

    try {
        const teachers = await apiFetch('/users?role=teacher');
        const currentCurator = await apiFetch(`/groups/${groupName}/curator`).catch(() => ({ id: null, fio: null }));

        let options = `<option value="">-- Не назначен --</option>`;
        teachers.forEach(t => {
            const selected = (t.id == currentCurator.id) ? 'selected' : '';
            const mark = (t.id == currentCurator.id) ? ' (текущий)' : '';
            options += `<option value="${t.id}" ${selected}>${t.fio}${mark}</option>`;
        });
        document.getElementById('curator-select').innerHTML = options;
        document.getElementById('curator-current-info').textContent = currentCurator.fio 
            ? `Текущий: ${currentCurator.fio}` : 'Куратор не назначен';
    } catch (err) { showToast('Ошибка: ' + err.message, 'error'); }
};

window.closeCuratorModal = function() {
    document.getElementById('curator-modal')?.classList.remove('active');
};

window.saveCurator = async function() {
    const groupName = document.getElementById('curator-modal-group-name').textContent;
    const teacherId = document.getElementById('curator-select').value;
    try {
        await apiFetch(`/groups/${groupName}/assign-curator`, {
            method: 'PUT',
            body: JSON.stringify({ teacher_id: teacherId ? parseInt(teacherId) : null })
        });
        showToast('Куратор обновлён', 'success');
        closeCuratorModal();
        loadGroupsGrid();
    } catch (err) { showToast(err.message, 'error'); }
};

// Удаление группы
window.openDeleteGroupModal = function(groupName) {
    document.getElementById('delete-group-name').textContent = groupName;
    document.getElementById('delete-group-modal').classList.add('active');
};
window.closeDeleteGroupModal = function() {
    document.getElementById('delete-group-modal')?.classList.remove('active');
};
window.confirmDeleteGroup = async function() {
    const name = document.getElementById('delete-group-name').textContent;
    try {
        await apiFetch(`/groups/${name}`, { method: 'DELETE' });
        showToast('Группа удалена', 'success');
        closeDeleteGroupModal();
        loadGroupsGrid();
    } catch (err) { showToast(err.message, 'error'); }
};

// Пароль
window.openPasswordModal = openPasswordModal;
window.closePasswordModal = closePasswordModal;
window.submitPasswordChange = submitPasswordChange;

// Пользователи
window.filterUsers = filterUsers;
window.openAddUserModal = openAddUserModal;
window.closeAddUserModal = closeAddUserModal;
window.toggleNewUserGroup = toggleNewUserGroup;
window.submitNewUser = submitNewUser;

// Группы (админ)
window.showCreateGroupModal = showCreateGroupModal;
window.closeCreateGroupModal = closeCreateGroupModal;
window.createGroup = createGroup;

// Дисциплины
window.editSubject = editSubject;
window.addSubject = addSubject;
window.deleteSubject = deleteSubject;

// Учебный план
window.uploadAcademicPlan = uploadAcademicPlan;
window.downloadAcademicPlan = downloadAcademicPlan;

// Журнал
window.loadJournal = loadJournal;
window.saveAllJournalEntries = saveAllJournalEntries;
window.markRowChanged = markRowChanged;
window.exportToExcel = exportToExcel;

// Рейтинг группы
window.loadGroupRating = loadGroupRating;
window.loadGroupRatingData = loadGroupRatingData;
window.addGroupRatingEvent = addGroupRatingEvent;

// Справки
window.uploadCertificate = uploadCertificate;
window.openCertFile = openCertFile;

// Уведомления
window.showToast = showToast;

// Тема
window.changeTheme = changeTheme;
window.loadTheme = loadTheme;

// Выход
window.logout = logout;
// Сделать функцию глобальной
window.assignCuratorToGroup = assignCuratorToGroup;

// Экспорт для отладки
window.app = { CONFIG, apiFetch };
