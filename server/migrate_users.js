require('dotenv').config();
const { Pool } = require('pg');
const bcrypt = require('bcrypt');

// Ваши данные из localStorage
const usersData = [{"id":1775555973810,"fio":"Быков К.В.","password":"hash_MTIzMTIzMTIz_mksipt","role":"sysadmin","group":null,"specialty":"","classGroup":null,"course":null,"createdAt":"2026-04-07T09:59:33.810Z","sessionEnd":1775557778914},{"id":1776935911244,"fio":"МарченкоДА","password":"hash_MTIzNDU2_mksipt","role":"teacher","group":null,"specialty":"","classGroup":null,"course":null,"combinedRoles":[],"createdAt":"2026-04-23T09:18:31.244Z","sessionEnd":null},{"id":1777005456541,"fio":"Пенькова АнгелинаМ","password":"MTIzNDU2","role":"teacher","group":null,"specialty":"","classGroups":["421ИСиП","151С"],"course":null,"combinedRoles":[],"subjects":[],"createdAt":"2026-04-24T04:37:36.541Z","sessionEnd":null},{"id":1777006820901,"fio":"Быков КВ","password":"MTIzNDU2","role":"methodist","group":null,"classGroups":[],"combinedRoles":[],"course":null},{"id":1777007377926,"fio":"Пенькова АМ","password":"MTIzNDU2","role":"sysadmin","group":null,"classGroups":[],"teachingGroups":[],"combinedRoles":[],"course":null},{"id":1777011839342,"fio":"МарченкоАВ","password":"MTIzNDU2","role":"methodist","group":null,"classGroups":[],"teachingGroups":[],"combinedRoles":[],"course":null},{"id":1777017289878,"fio":"Иванов ЗА","password":"MTIzNDU2","role":"student","group":"151ИСиП","classGroups":[],"teachingGroups":[],"combinedRoles":[],"course":1},{"id":1777018018311,"fio":"Баев Егор А","password":"MTIzNDU2","role":"student","group":"331ТПП","classGroups":[],"teachingGroups":[],"combinedRoles":[],"course":3},{"id":1777018813135,"fio":"Пенькова Ангелина Максимовна","password":"MTIzNDU2","role":"student","group":"421ИСиП","classGroups":[],"teachingGroups":[],"combinedRoles":[],"course":4},{"id":1777023246155,"fio":"Батенева АН","password":"MTIzNDU2","role":"student","group":"421ИСиП","classGroups":[],"teachingGroups":[],"combinedRoles":[],"course":4}];

const pool = new Pool({
  host: process.env.DB_HOST || 'localhost',
  port: parseInt(process.env.DB_PORT) || 5432,
  database: process.env.DB_NAME || 'mksipt_db',
  user: process.env.DB_USER || 'postgres',
  password: String(process.env.DB_PASS || ''),
});

async function migrate() {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    console.log('🔄 Начинаю миграцию пользователей...');

    // 1. Собираем все уникальные группы из данных
    const groupNames = new Set();
    usersData.forEach(u => {
      if (u.group) groupNames.add(u.group);
      (u.classGroups || []).forEach(g => groupNames.add(g));
      (u.teachingGroups || []).forEach(g => groupNames.add(g));
      if (u.classGroup) groupNames.add(u.classGroup); // обработка старого поля
    });

    // 2. Маппим названия групп на ID (создаём отсутствующие)
    const groupMap = {};
    for (const name of groupNames) {
      const trimmed = name.trim();
      const res = await client.query('SELECT id FROM groups WHERE name = $1', [trimmed]);
      if (res.rows.length > 0) {
        groupMap[trimmed] = res.rows[0].id;
      } else {
        const courseMatch = trimmed.match(/^(\d)/);
        const course = courseMatch ? parseInt(courseMatch[1]) : 1;
        const ins = await client.query(
          `INSERT INTO groups (name, course) VALUES ($1, $2) RETURNING id`,
          [trimmed, course]
        );
        groupMap[trimmed] = ins.rows[0].id;
        console.log(`  🆕 Создана группа: ${trimmed} (ID: ${ins.rows[0].id})`);
      }
    }

    // 3. Вставляем пользователей
    let imported = 0;
    for (const u of usersData) {
      // Декодируем пароль из base64 / кастомного формата
      let plainPwd = '123456';
      try {
        const raw = u.password.replace(/^hash_|_mksipt$/g, '');
        plainPwd = Buffer.from(raw, 'base64').toString('utf8');
      } catch {
        plainPwd = u.password || '123456';
      }

      const password_hash = await bcrypt.hash(plainPwd, 10);

      // Маппим группы в PG-массивы {id1,id2}
      const group_id = u.group ? groupMap[u.group] : null;
      const classGroups = (u.classGroups || (u.classGroup ? [u.classGroup] : [])).map(g => groupMap[g]).filter(Boolean);
      const teachingGroups = (u.teachingGroups || []).map(g => groupMap[g]).filter(Boolean);

      const class_groups_arr = classGroups.length ? `{${classGroups.join(',')}}` : '{}';
      const teaching_groups_arr = teachingGroups.length ? `{${teachingGroups.join(',')}}` : '{}';

      await client.query(`
        INSERT INTO users (id, fio, password_hash, role, group_id, course, class_groups, teaching_groups, created_at)
        VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)
        ON CONFLICT (id) DO UPDATE SET 
          fio=EXCLUDED.fio, 
          password_hash=EXCLUDED.password_hash, 
          role=EXCLUDED.role, 
          group_id=EXCLUDED.group_id, 
          course=EXCLUDED.course, 
          class_groups=EXCLUDED.class_groups, 
          teaching_groups=EXCLUDED.teaching_groups
      `, [
        u.id, u.fio, password_hash, u.role, group_id, u.course || null,
        class_groups_arr, teaching_groups_arr, u.createdAt || new Date()
      ]);
      imported++;
    }

    // Обновляем sequence для будущих auto-increment
    await client.query(`SELECT setval('users_id_seq', COALESCE((SELECT MAX(id) FROM users), 1000));`);

    await client.query('COMMIT');
    console.log(`✅ Миграция завершена! Импортировано пользователей: ${imported}`);
  } catch (e) {
    await client.query('ROLLBACK');
    console.error('❌ Ошибка миграции:', e.message);
    console.error('💡 Транзакция отменена. Данные не изменены.');
  } finally {
    client.release();
    await pool.end();
  }
}

migrate();