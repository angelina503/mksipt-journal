/**
 * ЭЖ МКСиПТ | Backend v10.0 (PostgreSQL + Express + JWT + Ролевая модель)
 * Запуск: cd server && node server.js
 */
require('dotenv').config();
const express = require('express');
const { Pool } = require('pg');
const bcrypt = require('bcrypt');
const jwt = require('jsonwebtoken');
const cors = require('cors');

const app = express();
app.use(cors({ origin: '*', credentials: true }));
app.use(express.json({ limit: '10mb' })); // Для загрузки справок/документов в base64

// ==================== БД ====================
const pool = new Pool({
  host: process.env.DB_HOST || 'localhost',
  port: parseInt(process.env.DB_PORT) || 5432,
  database: process.env.DB_NAME || 'mksipt_db',
  user: process.env.DB_USER || 'postgres',
  password: typeof process.env.DB_PASS === 'string' && process.env.DB_PASS.trim() 
    ? process.env.DB_PASS.trim() 
    : 'q123',
  ssl: process.env.NODE_ENV === 'production' 
  ? { rejectUnauthorized: false } 
  : false
});

const JWT_SECRET = process.env.JWT_SECRET || 'mksipt_diploma_secret_2026';

// Тест подключения при старте
pool.connect((err, client, release) => {
  if (err) console.error('❌ Ошибка подключения к БД:', err.message);
  else {
    client.query('SELECT NOW()', (err, res) => {
      release();
      if (err) console.error('❌ Ошибка запроса к БД:', err.message);
      else console.log('✅ PostgreSQL подключён успешно');
    });
  }
});

// ==================== MIDDLEWARE ====================
const auth = (req, res, next) => {
  const token = req.headers.authorization?.split(' ')[1];
  if (!token) return res.status(401).json({ error: 'Токен не предоставлен' });
  try { req.user = jwt.verify(token, JWT_SECRET); next(); }
  catch { res.status(403).json({ error: 'Недействительный токен' }); }
};

const requireRole = (...roles) => (req, res, next) => {
  if (!roles.includes(req.user.role)) return res.status(403).json({ error: 'Доступ запрещён' });
  next();
};

// Безопасный парсинг массивов PostgreSQL {1,2} -> [1,2] или NULL
const parsePgArr = (val) => {
  if (val === null || val === undefined || val === '{}') return [];
  if (Array.isArray(val)) return val;
  const nums = String(val).match(/\d+/g);
  return nums ? nums.map(Number) : [];
};

// ==================== AUTH ====================
app.post('/api/auth/login', async (req, res) => {
  try {
    const { fio, password } = req.body;
    if (!fio || !password) return res.status(400).json({ error: 'Укажите ФИО и пароль' });

    const { rows } = await pool.query(`
      SELECT u.*, g.name as group_name FROM users u 
      LEFT JOIN groups g ON u.group_id = g.id 
      WHERE LOWER(TRIM(u.fio)) = LOWER($1)`, [fio.trim()]);

    if (!rows.length) return res.status(401).json({ error: 'Пользователь не найден' });
    const user = rows[0];

    // Поддержка bcrypt (новый) и btoa (старый localStorage)
    let isValid = false;
    try { if (user.password_hash?.startsWith('$2')) isValid = bcrypt.compareSync(password, user.password_hash); } catch {}
    if (!isValid && user.password_hash) isValid = (user.password_hash === Buffer.from(password).toString('base64'));
    if (!isValid) return res.status(401).json({ error: 'Неверный пароль' });

    const safeUser = {
      id: user.id, fio: user.fio, role: user.role,
      group: user.group_name || null, course: user.course,
      classGroups: parsePgArr(user.class_groups),
      teachingGroups: parsePgArr(user.teaching_groups)
    };

    const token = jwt.sign({ id: safeUser.id, role: safeUser.role }, JWT_SECRET, { expiresIn: '24h' });
    res.json({ token, user: safeUser });
  } catch (e) { res.status(500).json({ error: e.message }); }
});

app.post('/api/auth/register', async (req, res) => {
  try {
    const { fio, password, role, group_name, access_code } = req.body;
    const codes = { teacher:'teacher2025', methodist:'methodist2025', deputy:'deputy2025', director:'director2025', admin:'admin2025', sysadmin:'admin2025' };
    if (role !== 'student' && access_code !== codes[role]) return res.status(400).json({ error: 'Неверный код доступа' });

    let group_id = null, course = null;
    if (role === 'student' && group_name) {
      const g = await pool.query('SELECT id, course FROM groups WHERE name = $1', [group_name.trim()]);
      if (!g.rows.length) return res.status(400).json({ error: 'Группа не найдена' });
      group_id = g.rows[0].id; course = g.rows[0].course;
    }

    const hash = await bcrypt.hash(password, 10);
    const { rows } = await pool.query(`
      INSERT INTO users (fio, password_hash, role, group_id, course) 
      VALUES ($1, $2, $3, $4, $5) RETURNING id, fio, role, group_id, course`,
      [fio, hash, role, group_id, course]);
    res.json(rows[0]);
  } catch (e) { res.status(500).json({ error: e.message }); }
});

// ==================== БАЗОВЫЕ ДАННЫЕ ====================
app.get('/api/test', (req, res) => res.json({ status: 'ok', time: new Date().toLocaleTimeString('ru-RU') }));
app.get('/api/db-test', async (req, res) => {
  try { await pool.query('SELECT 1'); res.json({ status: 'ok', message: '✅ PostgreSQL подключён!' }); }
  catch (e) { res.status(500).json({ status: 'error', message: e.message }); }
});

app.get('/api/users', auth, async (req, res) => {
  try {
    const { role } = req.query;
    const where = role ? `WHERE role = $1` : '';
    const params = role ? [role] : [];
    const { rows } = await pool.query(
      `SELECT id, fio, role, group_id, course, class_groups, teaching_groups FROM users ${where} ORDER BY fio`, params);
    
    const safeUsers = rows.map(u => ({
      id: u.id, fio: u.fio, role: u.role, group_id: u.group_id, course: u.course,
      classGroups: parsePgArr(u.class_groups), teachingGroups: parsePgArr(u.teaching_groups)
    }));
    res.json(safeUsers);
  } catch (e) { res.status(500).json({ error: e.message }); }
});

app.get('/api/groups', auth, async (req, res) => {
  try {
    const { rows } = await pool.query('SELECT id, name, specialty, course FROM groups ORDER BY course, name');
    res.json(rows);
  } catch (e) { res.status(500).json({ error: e.message }); }
});

app.get('/api/schedule', auth, async (req, res) => {
  try {
    const { rows } = await pool.query(`
      SELECT s.date, s.lesson, s.subject, g.name as group, s.room, u.fio as teacher 
      FROM schedule s JOIN groups g ON s.group_id = g.id JOIN users u ON s.teacher_id = u.id 
      ORDER BY s.date, s.lesson`);
    res.json(rows);
  } catch (e) { res.status(500).json({ error: e.message }); }
});

// ==================== СТУДЕНТ: СПРАВКИ ====================
// 🔹 СПИСОК СПРАВОК (с ФИО и Группой)
app.get('/api/student/certificates', auth, async (req, res) => {
    try {
        let query, params = [];
        
        if (req.user.role === 'student') {
            query = `SELECT c.id, c.file_name, c.description, c.created_at 
                     FROM certificates c WHERE c.student_id = $1 
                     ORDER BY c.created_at DESC`;
            params = [req.user.id];
        } else {
            // Преподаватель/Методист: JOIN с таблицами пользователей и групп
            const groups = [...(req.user.classGroups || []), ...(req.user.teachingGroups || [])];
            if (groups.length === 0) return res.json([]);

            query = `SELECT c.id, c.file_name, c.description, c.created_at, u.fio, g.name as group_name
                     FROM certificates c
                     JOIN users u ON c.student_id = u.id
                     LEFT JOIN groups g ON u.group_id = g.id
                     WHERE u.role = 'student' AND u.group_id = ANY($1::int[])
                     ORDER BY c.created_at DESC`;
            params = [groups];
        }

        const { rows } = await pool.query(query, params);
        res.json(rows);
    } catch (e) { res.status(500).json({ error: e.message }); }
});

// 🔹 ОТКРЫТИЕ/СКАЧИВАНИЕ ФАЙЛА СПРАВКИ
app.get('/api/student/certificates/:id/file', auth, async (req, res) => {
    try {
        const { rows } = await pool.query('SELECT file_data, file_name FROM certificates WHERE id = $1', [req.params.id]);
        if (!rows.length) return res.status(404).json({ error: 'Файл не найден' });
        // Возвращаем base64-строку для открытия в браузере
        res.json({ file_data: rows[0].file_data, file_name: rows[0].file_name });
    } catch (e) { res.status(500).json({ error: e.message }); }
});

// ==================== ПРЕПОДАВАТЕЛЬ: КТП ====================
app.get('/api/teacher/curriculum', auth, requireRole('teacher','methodist'), async (req, res) => {
  try {
    const { rows } = await pool.query(`
      SELECT c.*, s.name as subject, g.name as group_name FROM curriculum c
      JOIN subject_assignments sa ON c.assignment_id = sa.id
      JOIN subjects s ON sa.subject_id = s.id JOIN groups g ON sa.group_id = g.id
      WHERE sa.teacher_id = $1 ORDER BY s.name, c.week_num`, [req.user.id]);
    res.json(rows);
  } catch (e) { res.status(500).json({ error: e.message }); }
});

// ==================== УЧЕБНЫЙ ПЛАН ====================

// 🔹 СКАЧИВАНИЕ УЧЕБНОГО ПЛАНА (для преподавателя, методиста, зам. директора)
app.get('/api/academic-plans/:id/file', auth, requireRole('teacher','methodist','deputy'), async (req, res) => {
  try {
    const { rows } = await pool.query('SELECT file_data, title FROM academic_plans WHERE id = $1', [req.params.id]);
    if (!rows.length) return res.status(404).json({ error: 'Документ не найден' });
    res.json({ file_data: rows[0].file_data, title: rows[0].title });
  } catch (e) { res.status(500).json({ error: e.message }); }
});

// 🔹 ЗАГРУЗКА УЧЕБНОГО ПЛАНА (ТОЛЬКО МЕТОДИСТ)
app.post('/api/academic-plans', auth, requireRole('methodist'), async (req, res) => {
  try {
    const { title, file_data } = req.body;
    if (!title || !file_data) return res.status(400).json({ error: 'Укажите название и файл' });
    // 🔥 Явно указываем NOW(), чтобы created_at не был NULL
    await pool.query('INSERT INTO academic_plans (title, file_data, uploaded_by, created_at) VALUES ($1,$2,$3,NOW())', [title, file_data, req.user.id]);
    res.json({ status: 'ok' });
  } catch (e) { res.status(500).json({ error: e.message }); }
});

// 🔹 СКАЧИВАНИЕ ФАЙЛА УЧЕБНОГО ПЛАНА
app.get('/api/academic-plans/:id/file', auth, requireRole('teacher','methodist','deputy'), async (req, res) => {
  try {
    const { rows } = await pool.query('SELECT file_data, title FROM academic_plans WHERE id = $1', [req.params.id]);
    if (!rows.length) return res.status(404).json({ error: 'Документ не найден' });
    // Отдаём JSON с base64-данными и оригинальным именем
    res.json({ file_data: rows[0].file_data, title: rows[0].title });
  } catch (e) { 
    res.status(500).json({ error: e.message }); 
  }
});

// ==================== АДМИНИСТРАТОР ====================
app.get('/api/admin/staff', auth, requireRole('admin','sysadmin'), async (req, res) => {
  try {
    const { rows } = await pool.query(`SELECT id, fio, role, group_id, class_groups, teaching_groups FROM users WHERE role != 'student' ORDER BY fio`);
    res.json(rows.map(u => ({...u, classGroups: parsePgArr(u.class_groups), teachingGroups: parsePgArr(u.teaching_groups)})));
  } catch (e) { res.status(500).json({ error: e.message }); }
});
// 🔹 Назначение/изменение куратора группы (Админ) — ИСПРАВЛЕНО
app.put('/api/groups/:name/assign-curator', auth, requireRole('admin','sysadmin'), async (req, res) => {
  try {
    const { teacher_id } = req.body;
    const groupName = req.params.name;
    console.log(` [CURATOR] Группа: ${groupName}, Новый куратор ID: ${teacher_id}`);

    const grp = await pool.query('SELECT id FROM groups WHERE name=$1', [groupName]); // ✅ убран пробел
    if (!grp.rows.length) return res.status(404).json({ error: 'Группа не найдена' });
    const gid = grp.rows[0].id;

    const currentCurators = await pool.query(`
      SELECT id, class_groups FROM users 
      WHERE role = 'teacher' AND class_groups IS NOT NULL AND class_groups @ > ARRAY[$1]::INT[]`, 
      [gid]);

    for (const cur of currentCurators.rows) {
      await pool.query(
        'UPDATE users SET class_groups = array_remove(class_groups, $1) WHERE id = $2', // ✅ убран пробел
        [gid, cur.id]
      );
    }

    if (teacher_id && teacher_id !== 'null' && teacher_id !== null) { // ✅ убраны пробелы в &&
      const tid = parseInt(teacher_id);
      const teacher = await pool.query("SELECT id, class_groups FROM users WHERE id = $1 AND role = 'teacher'", [tid]); // ✅ убран пробел
      if (teacher.rows.length) {
        await pool.query(`
          UPDATE users SET class_groups = 
            CASE 
              WHEN class_groups IS NULL THEN ARRAY[$1]::INT[]
              WHEN NOT ($1 = ANY(class_groups)) THEN array_append(class_groups, $1)
              ELSE class_groups
            END 
          WHERE id = $2`, 
          [gid, tid]); // ✅ убран пробел
      }
    }
    res.json({ status: 'ok', message: 'Куратор обновлён' });
  } catch (e) {
    console.error('❌ [CURATOR] Ошибка:', e.message, e.stack);
    res.status(500).json({ error: e.message });
  }
});

// 🔹 УДАЛЕНИЕ ГРУППЫ (Админ)
app.delete('/api/groups/:name', auth, requireRole('admin', 'sysadmin'), async (req, res) => {
    try {
        const groupName = req.params.name;
        const grp = await pool.query('SELECT id FROM groups WHERE name = $1', [groupName]);
        if (!grp.rows.length) return res.status(404).json({ error: 'Группа не найдена' });
        const gid = grp.rows[0].id;

        // 1. Открепляем студентов (сбрасываем group_id в NULL, аккаунты остаются)
        await pool.query('UPDATE users SET group_id = NULL WHERE group_id = $1', [gid]);
        
        // 2. Удаляем ID группы из массивов кураторов/преподавателей
        await pool.query(`
            UPDATE users SET 
                class_groups = array_remove(COALESCE(class_groups, '{}'), $1),
                teaching_groups = array_remove(COALESCE(teaching_groups, '{}'), $1)
            WHERE class_groups @> ARRAY[$1] OR teaching_groups @> ARRAY[$1]
        `, [gid]);

        // 3. Удаляем запись группы
        await pool.query('DELETE FROM groups WHERE id = $1', [gid]);
        
        res.json({ status: 'ok', message: 'Группа удалена' });
    } catch (e) {
        console.error('❌ [DELETE GROUP]', e.message);
        res.status(500).json({ error: e.message });
    }
});

// 🔹 ПОЛУЧЕНИЕ ВСЕХ ДИСЦИПЛИН (Админ, Системный админ, Методист)
app.get('/api/admin/subjects', auth, requireRole('admin','sysadmin','methodist'), async (req, res) => {
  try { const { rows } = await pool.query('SELECT * FROM subjects ORDER BY name'); res.json(rows); }
  catch (e) { res.status(500).json({ error: e.message }); }
});

// 🔹 ДОБАВЛЕНИЕ ДИСЦИПЛИНЫ
app.post('/api/admin/subjects', auth, requireRole('admin','sysadmin','methodist'), async (req, res) => {
  try {
    const { name } = req.body;
    const { rows } = await pool.query('INSERT INTO subjects (name) VALUES ($1) RETURNING id, name', [name]);
    res.json(rows[0]);
  } catch (e) { res.status(500).json({ error: e.message }); }
});

// 🔹 ИЗМЕНЕНИЕ НАЗВАНИЯ ДИСЦИПЛИНЫ
app.put('/api/admin/subjects/:id', auth, requireRole('admin','sysadmin','methodist'), async (req, res) => {
  try {
    const { name } = req.body;
    const id = req.params.id;
    if (!name || !name.trim()) return res.status(400).json({ error: 'Название не может быть пустым' });
    const result = await pool.query('UPDATE subjects SET name = $1 WHERE id = $2 RETURNING id, name', [name.trim(), id]);
    if (result.rowCount === 0) return res.status(404).json({ error: 'Дисциплина не найдена' });
    res.json({ status: 'ok', data: result.rows[0] });
  } catch (e) {
    if (e.code === '23505') return res.status(400).json({ error: '⚠️ Дисциплина с таким названием уже существует' });
    res.status(500).json({ error: e.message });
  }
});

// 🔹 УДАЛЕНИЕ ДИСЦИПЛИНЫ (НОВОЕ)
app.delete('/api/admin/subjects/:id', auth, requireRole('admin','sysadmin','methodist'), async (req, res) => {
  try {
    const id = req.params.id;
    const result = await pool.query('DELETE FROM subjects WHERE id = $1 RETURNING id, name', [id]);
    if (result.rowCount === 0) return res.status(404).json({ error: 'Дисциплина не найдена' });
    res.json({ status: 'ok', message: 'Дисциплина удалена' });
  } catch (e) {
    // 23503 = Foreign Key Violation (дисциплина привязана к КТП или журналу)
    if (e.code === '23503') return res.status(400).json({ error: '⛔ Нельзя удалить: дисциплина используется в учебных программах или журнале' });
    res.status(500).json({ error: e.message });
  }
});

// 🔹 ПОЛУЧЕНИЕ ВСЕХ ПОЛЬЗОВАТЕЛЕЙ (Админ)
app.get('/api/admin/users', auth, requireRole('admin','sysadmin'), async (req, res) => {
    try {
        const { rows } = await pool.query(`
            SELECT id, fio, role, group_id, course, class_groups, teaching_groups 
            FROM users ORDER BY role, fio`);
        res.json(rows.map(u => ({
            ...u, 
            classGroups: parsePgArr(u.class_groups), 
            teachingGroups: parsePgArr(u.teaching_groups)
        })));
    } catch (e) { res.status(500).json({ error: e.message }); }
});

// 🔹 СМЕНА ПАРОЛЯ ПОЛЬЗОВАТЕЛЯ (Админ)
app.put('/api/admin/users/:id/password', auth, requireRole('admin','sysadmin'), async (req, res) => {
    try {
        const { password } = req.body;
        if (!password || password.length < 4) return res.status(400).json({ error: 'Пароль слишком короткий' });
        const hash = await bcrypt.hash(password, 10);
        await pool.query('UPDATE users SET password_hash = $1 WHERE id = $2', [hash, req.params.id]);
        res.json({ status: 'ok', message: 'Пароль изменён' });
    } catch (e) { res.status(500).json({ error: e.message }); }
});

// 🔹 СОЗДАНИЕ ПОЛЬЗОВАТЕЛЯ (Админ — без кода доступа)
app.post('/api/admin/users', auth, requireRole('admin','sysadmin'), async (req, res) => {
  try {
    const { fio, password, role, group_name } = req.body;
    if (!fio || !password || !role) return res.status(400).json({ error: 'Укажите ФИО, пароль и роль' });
    if (password.length < 4) return res.status(400).json({ error: 'Пароль минимум 4 символа' });

    let group_id = null, course = null;
    if (role === 'student' && group_name) {
      const g = await pool.query('SELECT id, course FROM groups WHERE name = $1', [group_name.trim()]);
      if (!g.rows.length) return res.status(400).json({ error: 'Группа не найдена' });
      group_id = g.rows[0].id; course = g.rows[0].course;
    }

    const hash = await bcrypt.hash(password, 10);
    const { rows } = await pool.query(`
      INSERT INTO users (fio, password_hash, role, group_id, course)
      VALUES ($1, $2, $3, $4, $5) RETURNING id, fio, role`,
      [fio.trim(), hash, role, group_id, course]);
      
    res.json({ status: 'ok', message: 'Пользователь создан', user: rows[0] });
  } catch (e) {
    if (e.code === '23505') return res.status(400).json({ error: '⚠️ Пользователь с таким ФИО уже существует' });
    res.status(500).json({ error: e.message });
  }
});

// 🔹 СОЗДАНИЕ ГРУППЫ (Админ)
app.post('/api/admin/groups', auth, requireRole('admin','sysadmin'), async (req, res) => {
    try {
        const { name, specialty, course } = req.body;
        if (!name) return res.status(400).json({ error: 'Укажите название группы' });
        // Проверка на дубликат
        const exists = await pool.query('SELECT id FROM groups WHERE name=$1', [name]);
        if (exists.rows.length) return res.status(400).json({ error: 'Группа с таким названием уже существует' });

        const { rows } = await pool.query(
            'INSERT INTO groups (name, specialty, course, created_at) VALUES ($1, $2, $3, NOW()) RETURNING *',
            [name, specialty || null, course || 1]
        );
        res.json(rows[0]);
    } catch (e) { 
        if (e.code === '23505') return res.status(400).json({ error: 'Группа уже существует' });
        res.status(500).json({ error: e.message }); 
    }
});

// ==================== ГЛОБАЛЬНЫЕ ОБРАБОТЧИКИ ====================
app.use((err, req, res, next) => {
  console.error('💥 SERVER ERROR:', err.stack);
  res.status(500).json({ error: 'Внутренняя ошибка сервера' });
});

const PORT = process.env.PORT || 3000;
// 🔹 ГРУППЫ: Студенты, Куратор, Назначение
app.get('/api/groups/:name/students', auth, async (req, res) => {
  try {
    const { rows } = await pool.query(`
      SELECT u.id, u.fio, u.course FROM users u 
      JOIN groups g ON u.group_id = g.id 
      WHERE g.name = $1 AND u.role = 'student' ORDER BY u.fio`, [req.params.name]);
    res.json(rows);
  } catch (e) { res.status(500).json({ error: e.message }); }
});

app.get('/api/groups/:name/curator', auth, async (req, res) => {
  try {
    const grp = await pool.query('SELECT id FROM groups WHERE name=$1', [req.params.name]);
    if (!grp.rows.length) return res.json({ id: null, fio: null });
    const { rows } = await pool.query(`
      SELECT id, fio FROM users WHERE role='teacher' AND $1 = ANY(class_groups) LIMIT 1`, 
      [grp.rows[0].id]);
    res.json(rows.length ? rows[0] : { id: null, fio: null });
  } catch (e) { res.status(500).json({ error: e.message }); }
});

app.put('/api/groups/:name/assign-curator', auth, requireRole('admin','sysadmin'), async (req, res) => {
  try {
    const { teacher_id } = req.body;
    const grp = await pool.query('SELECT id FROM groups WHERE name=$1', [req.params.name]);
    if (!grp.rows.length) return res.status(404).json({ error: 'Группа не найдена' });
    const gid = grp.rows[0].id;
    // Добавляем группу в массив class_groups, если её там ещё нет
    await pool.query(`UPDATE users SET class_groups = array_append(class_groups, $1) WHERE id=$2 AND NOT ($1 = ANY(class_groups))`, [gid, teacher_id]);
    res.json({ status: 'ok' });
  } catch (e) { res.status(500).json({ error: e.message }); }
});

// 🔹 ДИСЦИПЛИНЫ: Редактирование
// 🔹 Назначение/изменение куратора группы (Админ)
app.put('/api/groups/:name/assign-curator', auth, requireRole('admin','sysadmin'), async (req, res) => {
  try {
    const { teacher_id } = req.body;
    const groupName = req.params.name;
    

    // Находим ID группы
    const grp = await pool.query('SELECT id FROM groups WHERE name=$1', [groupName]);
    if (!grp.rows.length) return res.status(404).json({ error: 'Группа не найдена' });
    const gid = grp.rows[0].id;
    
    // 🔹 1. Находим текущего куратора и удаляем у него эту группу
    const currentCurator = await pool.query(`
      SELECT id, class_groups FROM users 
      WHERE role='teacher' AND $1 = ANY(class_groups)`, [gid]);
    
    if (currentCurator.rows.length) {
      const cur = currentCurator.rows[0];
      const newGroups = (cur.class_groups || []).filter(id => id !== gid);
      await pool.query('UPDATE users SET class_groups=$1 WHERE id=$2', [newGroups, cur.id]);
    }
    
    // 🔹 2. Добавляем группу новому куратору (если указан)
    if (teacher_id) {
      await pool.query(`
        UPDATE users SET class_groups = array_append(class_groups, $1) 
        WHERE id=$2 AND NOT ($1 = ANY(class_groups))`, [gid, teacher_id]);
    }
    
    res.json({ status: 'ok', message: 'Куратор обновлён' });
  } catch (e) { 
    console.error('❌ [ASSIGN-CURATOR] Ошибка:', e.message);
    res.status(500).json({ error: e.message }); 
  }
});

// 🔹 СОТРУДНИКИ: Удаление
app.delete('/api/admin/staff/:id', auth, requireRole('admin','sysadmin'), async (req, res) => {
  try {
    await pool.query('DELETE FROM users WHERE id=$1', [req.params.id]);
    res.json({ status: 'ok' });
  } catch (e) { res.status(500).json({ error: e.message }); }
});
// 🔹 ОБНОВЛЕНИЕ СВЕДЕНИЙ О ГРУППЕ
app.put('/api/groups/:name', auth, requireRole('admin', 'sysadmin'), async (req, res) => {
  try {
    const { name, specialty, course } = req.body;
    const oldName = req.params.name;
    await pool.query(
      'UPDATE groups SET name=$1, specialty=$2, course=$3 WHERE name=$4',
      [name, specialty || null, course || null, oldName]
    );
    res.json({ status: 'ok', message: 'Группа обновлена' });
  } catch (e) { res.status(500).json({ error: e.message }); }
});

// 🔹 ОТЧИСЛЕНИЕ СТУДЕНТА (сбрасывает группу, сохраняет аккаунт)
app.put('/api/users/:id/expel', auth, requireRole('admin', 'sysadmin'), async (req, res) => {
  try {
    // ✅ Исправлены кавычки: двойные снаружи, одинарные внутри SQL
    await pool.query("UPDATE users SET group_id = NULL WHERE id = $1 AND role = 'student'", [req.params.id]);
    res.json({ status: 'ok', message: 'Студент отчислен из группы' });
  } catch (e) { res.status(500).json({ error: e.message }); }
});

// 🔹 ИЗМЕНЕНИЕ НАЗВАНИЯ ДИСЦИПЛИНЫ (Админ, Системный админ, Методист)
app.put('/api/admin/subjects/:id', auth, requireRole('admin', 'sysadmin', 'methodist'), async (req, res) => {
try {
const { name } = req.body;
const id = req.params.id;
if (!name || !name.trim()) return res.status(400).json({ error: 'Название не может быть пустым' });
const result = await pool.query(
  'UPDATE subjects SET name = $1 WHERE id = $2 RETURNING id, name', 
  [name.trim(), id]
);

if (result.rowCount === 0) return res.status(404).json({ error: 'Дисциплина не найдена' });
res.json({ status: 'ok', data: result.rows[0] });
} catch (e) {
if (e.code === '23505') return res.status(400).json({ error: '⚠️ Дисциплина с таким названием уже существует' });
console.error('❌ [PUT SUBJECT]', e.message);
res.status(500).json({ error: e.message });
}
});

// 🔹 ПОЛУЧЕНИЕ ТЕМ ИЗ КТП ДЛЯ ГРУППЫ И ПРЕДМЕТА
app.get('/api/curriculum/topics', auth, requireRole('teacher'), async (req, res) => {
  try {
    const { group_id, subject } = req.query;
    if (!group_id || !subject) return res.status(400).json({ error: 'Укажите group_id и subject' });

    // Находим teacher_id и subject_id для привязки
    const teacher = await pool.query('SELECT id FROM users WHERE id = $1 AND role = \'teacher\'', [req.user.id]);
    if (!teacher.rows.length) return res.status(403).json({ error: 'Доступ запрещён' });

    const { rows } = await pool.query(`
      SELECT c.week_num, c.topic, c.hours 
      FROM curriculum c
      JOIN subject_assignments sa ON c.assignment_id = sa.id
      JOIN subjects s ON sa.subject_id = s.id
      WHERE sa.group_id = $1 AND s.name = $2 AND sa.teacher_id = $3
      ORDER BY c.week_num`, 
      [group_id, subject, req.user.id]);
    
    res.json(rows);
  } catch (e) { 
    console.error('❌ [CURRICULUM TOPICS]', e.message);
    res.status(500).json({ error: e.message }); 
  }
});
// GET: Загрузка журнала
// ==================== ЖУРНАЛ ПРЕПОДАВАТЕЛЯ (ИСПРАВЛЕНО) ====================

// 🔹 Получение студентов группы для журнала
app.get('/api/journal/students/:group_id', auth, requireRole('teacher'), async (req, res) => {
  try {
    const { rows } = await pool.query(
      `SELECT id, fio FROM users WHERE group_id = $1 AND role = 'student' ORDER BY fio`, 
      [req.params.group_id]
    );
    res.json(rows);
  } catch (e) { res.status(500).json({ error: e.message }); }
});

// ==================== ЖУРНАЛ (ОЧИЩЕНО ОТ ДУБЛЕЙ) ====================
// 🔹 GET: Преподаватель загружает журнал
app.get('/api/journal', auth, requireRole('teacher'), async (req, res) => {
    try {
        const { group_id, subject, date, topic } = req.query;
        let query = `SELECT * FROM journal_entries WHERE teacher_id = $1`;
        let params = [req.user.id];
        
        if (group_id) { query += ` AND group_id = $${params.length + 1}`; params.push(group_id); }
        if (subject) { query += ` AND subject = $${params.length + 1}`; params.push(subject); }
        if (date) { query += ` AND date = $${params.length + 1}`; params.push(date); }
        if (topic && topic.trim()) { query += ` AND topic = $${params.length + 1}`; params.push(topic.trim()); }
        
        query += ` ORDER BY date DESC, lesson_num ASC`;
        const { rows } = await pool.query(query, params);
        res.json(rows);
    } catch (e) { res.status(500).json({ error: e.message }); }
});

// 🔹 POST: Преподаватель сохраняет запись (оценку/явку)
app.post('/api/journal', auth, requireRole('teacher'), async (req, res) => {
    try {
        const { date, lesson_num, topic, group_id, subject, student_id, attendance, grade } = req.body;
        const { rows } = await pool.query(`
            INSERT INTO journal_entries 
              (date, lesson_num, topic, group_id, subject, student_id, attendance, grade, teacher_id)
            VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9)
            ON CONFLICT (date, lesson_num, group_id, subject, student_id, topic) 
            DO UPDATE SET attendance = EXCLUDED.attendance, grade = EXCLUDED.grade
            RETURNING id`, 
            [date, lesson_num, topic, group_id, subject, student_id, attendance, grade, req.user.id]);
        res.json(rows[0]);
    } catch (e) { res.status(500).json({ error: e.message }); }
});

// ==================== СТУДЕНТ: ОЦЕНКИ И ЯВКА (НОВЫЕ ЭНДПОИНТЫ) ====================
// 🔹 Студент загружает свои оценки из журнала
app.get('/api/student/grades', auth, async (req, res) => {
    try {
        const { rows } = await pool.query(`
            SELECT id, date, subject, grade, 'Журнал' as type
            FROM journal_entries 
            WHERE student_id = $1 AND grade IS NOT NULL AND grade != ''
            ORDER BY date DESC`, [req.user.id]);
        res.json(rows);
    } catch (e) { res.status(500).json({ error: e.message }); }
});

// 🔹 Студент загружает свою явку из журнала
app.get('/api/student/attendance', auth, async (req, res) => {
    try {
        const { rows } = await pool.query(`
            SELECT id, date, subject, lesson_num as lesson, attendance as status
            FROM journal_entries 
            WHERE student_id = $1 AND attendance IS NOT NULL
            ORDER BY date DESC`, [req.user.id]);
        res.json(rows);
    } catch (e) { res.status(500).json({ error: e.message }); }
});
const path = require('path');

// Раздаём статические файлы (HTML, CSS, JS)
app.use(express.static(path.join(__dirname, '../public')));

// Все остальные запросы → index.html (SPA-режим)
app.get('*', (req, res) => {
  res.sendFile(path.join(__dirname, '../public', 'index.html'));
});
const path = require('path');

// ✅ Раздаём фронтенд (index.html, css, js)
app.use(express.static(path.join(__dirname, '../public')));

// ✅ Все запросы, кроме /api/*, отдают index.html
app.get('*', (req, res, next) => {
  if (req.path.startsWith('/api')) return next();
  res.sendFile(path.join(__dirname, '../public', 'index.html'));
});
// POST: Сохранение запис
app.listen(PORT, '0.0.0.0', () => {
  console.log(`✅ Backend запущен на http://localhost:${PORT}`);
  console.log(`🔗 Тест: http://localhost:${PORT}/api/test`);
  console.log(`🔗 БД:  http://localhost:${PORT}/api/db-test`);
});