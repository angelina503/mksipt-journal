/** ЭЖ МКСиПТ | Конфигурация и API-клиент */
const CONFIG = {
    SESSION_TIMEOUT: 30 * 60 * 1000,
    KEYS: { groups: 'mksipt_groups', settings: 'mksipt_settings', rating: 'mksipt_rating', groupRating: 'mksipt_group_rating', attendance: 'mksipt_attendance', grades: 'mksipt_grades', sessions: 'mksipt_sessions', certs: 'mksipt_certs' },
    ROLES: {
        student: ['dashboard','schedule','session','rating','attendance','certificates','grades','profile'],
        teacher: ['dashboard','schedule','journal','group-rating','groups','curriculum','academic-plan','certificates','profile'],
        methodist: ['dashboard','schedule','groups','curriculum','academic-plan','certificates','profile'],
        deputy: ['dashboard','schedule','groups','curriculum','academic-plan','profile'],
        admin: ['dashboard','schedule','groups','staff','subjects','profile'],
        sysadmin: ['dashboard','schedule','groups','staff','subjects','profile']
    },
    LESSON_TIMES: {'1':'08:30-10:00','2':'10:20-11:50','3':'12:40-14:10','4':'14:30-16:00','5':'16:20-17:50'},
    WEEKDAYS: ['Пн','Вт','Ср','Чт','Пт','Сб'],
    SPECIALTIES: {'ИСиП':'Информ. системы','ТПП':'Пищ. технологии','ТИК':'Индустрия красоты'},
    SUBJECTS: ['Основы алгоритмизации','Базы данных','Веб-разработка','Иностранный язык','Физическая культура']
};

const API_URL = 'http://localhost:3000/api';
window.getToken = () => localStorage.getItem('mksipt_token');
window.cachedUsers = [];
window.cachedGroups = [];

window.apiFetch = async function(endpoint, options = {}) {
    const token = window.getToken();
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
        console.warn(`⚠️ API fallback: ${endpoint} | ${e.message}`);
        if (endpoint === '/users') return window.cachedUsers?.length ? window.cachedUsers : getDB('users');
        if (endpoint === '/groups') return window.cachedGroups?.length ? window.cachedGroups : getDB('groups');
        return [];
    }
};

const getDB = (k) => { try { return JSON.parse(localStorage.getItem(CONFIG.KEYS[k])) || []; } catch { return []; } };
const setDB = (k, v) => localStorage.setItem(CONFIG.KEYS[k], JSON.stringify(v));
const getObj = (k) => { try { return JSON.parse(localStorage.getItem(CONFIG.KEYS[k])) || {}; } catch { return {}; } };
const setObj = (k, v) => localStorage.setItem(CONFIG.KEYS[k], JSON.stringify(v));
window.getObj = getObj; window.setObj = setObj;

window.isDateInPeriod = function(dateStr, period) {
    const d = new Date(dateStr), now = new Date();
    if (period === 'week') { const w = new Date(); w.setDate(now.getDate()-7); return d >= w; }
    if (period === 'month') return d.getMonth()===now.getMonth() && d.getFullYear()===now.getFullYear();
    if (period === 'year') return d.getFullYear()===now.getFullYear();
    if (period === 'semester') { const m=d.getMonth(), nm=now.getMonth(); return (nm>=8||nm===0 ? m>=8||m===0 : m>=1&&m<=6); }
    return true;
};

window.getGroupNamesByIds = function(ids) {
    if (!ids?.length) return [];
    return ids.map(id => {
        const found = (window.cachedGroups||[]).find(g => g.id == id);
        return found ? found.name : `Группа ID:${id}`;
    });
};

window.refreshProfileGroupNames = function() {
    if (currentUser?.role !== 'teacher' || !window.cachedGroups?.length) return;
    const elTeaching = document.getElementById('profile-teaching-list');
    if (elTeaching) {
        const names = window.getGroupNamesByIds(currentUser.teachingGroups);
        elTeaching.innerHTML = names.length ? names.map(g => `<span class="badge">${g}</span>`).join(' ') : '<span style="color:gray">Группы не назначены</span>';
    }
    window.renderClassGroups?.();
};