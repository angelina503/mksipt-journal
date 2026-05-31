/** ЭЖ МКСиПТ | Администрирование */
async function loadStaff() { 
    const tbody=document.getElementById('staff-body'); if(!tbody) return; 
    try{const r=await window.apiFetch('/admin/users'); window.cachedAdminUsers=r; window.filterUsers('all');}
    catch(e){tbody.innerHTML='<tr><td colspan="3" style="color:red">Ошибка</td></tr>';} 
}

window.filterUsers = function(role) { 
    document.querySelectorAll('.role-filter-btn').forEach(b=>{b.classList.toggle('btn-primary',b.dataset.role===role);b.classList.toggle('btn-outline',b.dataset.role!==role);}); 
    const f=role==='all'?window.cachedAdminUsers:window.cachedAdminUsers.filter(u=>{if(role==='admin') return u.role==='admin'||u.role==='sysadmin'; if(role==='director') return u.role==='director'||u.role==='deputy'; return u.role===role;}); 
    renderUserTable(f);  
};

function renderUserTable(users) { 
    const tbody=document.getElementById('staff-body'); if(!tbody)return; if(!users.length) return tbody.innerHTML='<tr><td colspan="3">Нет пользователей</td></tr>'; 
    const rc={student:'background:#e3f2fd;color:#1565c0;',teacher:'background:#e8f5e9;color:#2e7d32;',methodist:'background:#fff3e0;color:#ef6c00;',deputy:'background:#f3e5f5;color:#7b1fa2;',director:'background:#ffebee;color:#c62828;',admin:'background:#eceff1;color:#37474f;',sysadmin:'background:#212121;color:#ffffff;'}; 
    tbody.innerHTML=users.map(r=>`<tr><td><b>${r.fio}</b></td><td><span class="badge" style="${rc[r.role]||''}">${r.role}</span></td><td><button class="btn-small btn-outline" onclick="window.openPasswordModal(${r.id},'${r.fio.replace(/'/g,"\\'")}')" style="margin-right:5px">🔑</button>${r.role==='student'?`<button class="btn-small btn-danger" onclick="window.expelFromGroup(${r.id})">📤</button>`:`<button class="btn-small btn-danger" onclick="window.removeStaff(${r.id})">🗑️</button>`}</td></tr>`).join(''); 
}

window.removeStaff = async function(id) { if(!confirm('⚠️ Удалить сотрудника?')) return; try{await window.apiFetch(`/admin/staff/${id}`,{method:'DELETE'}); window.showToast('✅ Удалён','success'); loadStaff();}catch(e){window.showToast(e.message,'error');} };
window.expelFromGroup = async function(id) { const f=prompt('ФИО для подтверждения:'); if(!f) return; try{await window.apiFetch(`/users/${id}/expel`,{method:'PUT'}); window.showToast('✅ Отчислен','success'); loadStaff();}catch(e){window.showToast(e.message,'error');} };

window.openAddUserModal = async function() { 
    document.getElementById('new-user-fio').value=''; document.getElementById('new-user-pass').value=''; document.getElementById('new-user-pass-confirm').value=''; document.getElementById('new-user-role').value='student'; 
    const gs=document.getElementById('new-user-group'); if(gs.options.length<=1) try{const g=await window.apiFetch('/groups'); gs.innerHTML='<option value="">-- Группа --</option>'+g.map(x=>`<option value="${x.name}">${x.name}</option>`).join('');}catch{gs.innerHTML='<option>Ошибка</option>';} 
    window.toggleNewUserGroup(); document.getElementById('add-user-modal').classList.add('active'); 
};
window.toggleNewUserGroup = function() { document.getElementById('new-user-group-row').style.display=document.getElementById('new-user-role').value==='student'?'block':'none'; };
window.submitNewUser = async function() { 
    const fio=document.getElementById('new-user-fio').value.trim(), role=document.getElementById('new-user-role').value, gn=document.getElementById('new-user-group').value, p=document.getElementById('new-user-pass').value, pc=document.getElementById('new-user-pass-confirm').value; 
    if(!fio) return window.showToast('⚠️ ФИО','warning'); if(p.length<4) return window.showToast('⚠️ Пароль мин. 4 символа','warning'); if(p!==pc) return window.showToast('❌ Пароли не совпадают','error'); if(role==='student'&&!gn) return window.showToast('⚠️ Группа','warning'); 
    try{await window.apiFetch('/admin/users',{method:'POST',body:JSON.stringify({fio,password:p,role,group_name:role==='student'?gn:null})}); window.showToast('✅ Создан','success'); window.closeAddUserModal(); window.cachedAdminUsers=[]; loadStaff();}catch(e){window.showToast(e.message,'error');}
};

async function loadSubjects() { const tbody=document.getElementById('subj-body'); if(!tbody)return; try{const r=await window.apiFetch('/admin/subjects'); tbody.innerHTML=r.map(x=>`<tr><td id="subj-name-${x.id}">${x.name}</td><td><button class="btn-small btn-outline" onclick="window.editSubject(${x.id})">✏️</button> <button class="btn-small btn-danger" onclick="window.deleteSubject(${x.id},'${x.name.replace(/'/g,"\\'")}')">🗑️</button></td></tr>`).join('');}catch(e){tbody.innerHTML='<tr><td>Ошибка</td></tr>';} }
window.editSubject = async function(id) { const el=document.getElementById(`subj-name-${id}`); if(!el)return; const n=prompt('Новое название:',el.textContent.trim()); if(!n||!n.trim())return; try{await window.apiFetch(`/admin/subjects/${id}`,{method:'PUT',body:JSON.stringify({name:n.trim()})}); window.showToast('✅ Изменено','success'); loadSubjects();}catch(e){window.showToast(e.message,'error');}};
window.addSubject = async function() { const n=document.getElementById('subj-name')?.value.trim(); if(!n) return window.showToast('⚠️ Название','warning'); try{await window.apiFetch('/admin/subjects',{method:'POST',body:JSON.stringify({name:n})}); window.showToast('✅ Добавлена','success'); document.getElementById('subj-name').value=''; loadSubjects();}catch(e){window.showToast(e.message,'error');}};
window.deleteSubject = async function(id, name) { if(!confirm(`Удалить «${name}»?`))return; try{await window.apiFetch(`/admin/subjects/${id}`,{method:'DELETE'}); window.showToast('✅ Удалена','success'); loadSubjects();}catch(e){window.showToast(e.message,'error');}};

async function loadGroupsGrid() { 
    const grid=document.getElementById('groups-grid'); if(!grid) return; grid.innerHTML='<p>Загрузка...</p>'; 
    try{
        const g=await window.apiFetch('/groups'); window.cachedGroups=g; 
        const isAdmin=['admin','sysadmin'].includes(currentUser?.role); 
        let vis=g; if(currentUser?.role==='teacher') vis=g.filter(x=>[...currentUser.teachingGroups,...currentUser.classGroups].includes(x.id)); 
        if(!vis.length) return grid.innerHTML='<div class="empty-state"><i class="fas fa-info-circle"></i><h3>Нет групп</h3></div>'; 
        const curs=await Promise.all(vis.map(async x=>{const c=await window.apiFetch(`/groups/${x.name}/curator`).catch(()=>({fio:null})); return {name:x.name,course:x.course,spec:x.specialty,cur:c.fio};})); 
        vis.forEach((x,i)=>{
            const c=curs[i]; const badge=c.cur?`<div><span class="badge" style="background:#e0f2fe;color:#0369a1">👤 ${c.cur}</span></div>`:`<div style="color:#999;font-size:0.85rem">👤 Не назначен</div>`; 
            const ab=isAdmin?`<button class="btn-small btn-outline" onclick="event.stopPropagation();window.assignCuratorToGroup('${x.name}')">👤</button> <button class="btn-small btn-outline" onclick="event.stopPropagation();window.openEditGroupModal('${x.name}')">✏️</button> <button class="btn-small btn-danger" onclick="event.stopPropagation();window.deleteGroup('${x.name}')">🗑️</button>`:''; 
            grid.innerHTML+=`<div class="group-card" onclick="window.openGroupModal('${x.name}')"><h4>📋 ${x.name}</h4><p>Курс: ${x.course} | ${x.spec}</p>${badge}<div class="group-actions" style="margin-top:10px;min-height:36px;display:flex;gap:8px;align-items:center">${ab}</div></div>`;
        }); 
    }catch(e){grid.innerHTML=`<p style="color:red">Ошибка: ${e.message}</p>`;} 
}

window.openGroupModal = async function(name) { 
    const m=document.getElementById('group-list-modal'); document.getElementById('modal-group-title').textContent=`Группа ${name}`; document.getElementById('modal-curator').textContent='Загрузка...'; document.getElementById('modal-group-body').innerHTML='<tr><td colspan="2">Загрузка...</td></tr>'; m.classList.add('active'); 
    try{const [st,cr]=await Promise.all([window.apiFetch(`/groups/${name}/students`), window.apiFetch(`/groups/${name}/curator`)]); document.getElementById('modal-curator').textContent=cr.fio||'Не назначен'; const tb=document.getElementById('modal-group-body'); tb.innerHTML=st.length?st.map((s,i)=>`<tr><td>${i+1}</td><td>${s.fio}</td></tr>`).join(''):'<tr><td colspan="2">Нет студентов</td></tr>';}
    catch(e){document.getElementById('modal-group-body').innerHTML=`<tr><td style="color:red">${e.message}</td></tr>`;} 
};

window.assignCuratorToGroup = async function(name) { 
    const t=await window.apiFetch('/users?role=teacher').catch(()=>[]); if(!t.length) return window.showToast('⚠️ Нет преподавателей','warning'); 
    const cur=await window.apiFetch(`/groups/${name}/curator`).catch(()=>({fio:null,id:null})); 
    const list=t.map((x,i)=>`${i+1}. ${x.fio}${x.id===cur.id?' 👈':''}`).join('\n'); 
    const ch=prompt(`Куратор для ${name}:\n${list}\n\n${cur.id?'Текущий: '+cur.fio+'\nВведите 0 для снятия:':'Выберите номер:'}`, '1'); const idx=parseInt(ch)-1; 
    if(ch==='0'||ch==='') try{await window.apiFetch(`/groups/${name}/assign-curator`,{method:'PUT',body:JSON.stringify({teacher_id:null})}); window.showToast('✅ Снят','success'); loadGroupsGrid();}catch(e){window.showToast(e.message,'error');} 
    else if(t[idx]) { if (t[idx].id===cur.id) return window.showToast('ℹ️ Уже куратор','info'); try{await window.apiFetch(`/groups/${name}/assign-curator`,{method:'PUT',body:JSON.stringify({teacher_id:t[idx].id})}); window.showToast(`✅ ${t[idx].fio} назначен`,'success'); loadGroupsGrid();}catch(e){window.showToast(e.message,'error');} } 
};

window.openEditGroupModal = async function(name) { 
    try{let g=window.cachedGroups.find(x=>x.name===name); if(!g){window.cachedGroups=await window.apiFetch('/groups'); g=window.cachedGroups.find(x=>x.name===name);} if(!g) return window.showToast('❌ Не найдена','error'); 
    document.getElementById('edit-group-old-name').value=g.name; document.getElementById('edit-group-name').value=g.name; document.getElementById('edit-group-specialty').value=g.specialty||''; document.getElementById('edit-group-course').value=g.course||1; 
    const st=await window.apiFetch(`/groups/${g.name}/students`); const el=document.getElementById('edit-group-students-list'); 
    el.innerHTML=st.length?st.map(s=>`<div class="student-row"><span>${s.fio}</span><button class="btn btn-danger" onclick="window.expelStudent(${s.id},'${s.fio.replace(/'/g,"\\'")}')">📤</button></div>`).join(''):'<div style="padding:15px;text-align:center;color:#888">Нет студентов</div>'; 
    document.getElementById('edit-group-modal').classList.add('active'); }catch(e){window.showToast('Ошибка: '+e.message,'error');} 
};

window.saveGroupChanges = async function() {  
    const old=document.getElementById('edit-group-old-name').value, n=document.getElementById('edit-group-name').value.trim(), s=document.getElementById('edit-group-specialty').value.trim(), c=document.getElementById('edit-group-course').value; if(!n) return window.showToast('⚠️ Название','warning'); 
    try{await window.apiFetch(`/groups/${old}`,{method:'PUT',body:JSON.stringify({name:n,specialty:s,course:c})}); window.showToast('✅ Обновлена','success'); window.closeEditGroupModal(); loadGroupsGrid();}catch(e){window.showToast(e.message,'error');}
};
window.expelStudent = async function(id, fio) { if(!confirm(`Отчислить ${fio}?`)) return; try{await window.apiFetch(`/users/${id}/expel`,{method:'PUT'}); window.showToast('✅ Отчислен','success'); window.openEditGroupModal(document.getElementById('edit-group-old-name').value);}catch(e){window.showToast(e.message,'error');}};
window.showCreateGroupModal = function() { if(!['admin','sysadmin'].includes(currentUser?.role)) return window.showToast('⚠️ Только админу','warning'); document.getElementById('new-group-name').value=''; document.getElementById('new-group-specialty').value=''; document.getElementById('new-group-course').value='1'; document.getElementById('create-group-modal').classList.add('active'); };
window.createGroup = async function(e) { if(e) e.preventDefault(); const n=document.getElementById('new-group-name').value.trim(), s=document.getElementById('new-group-specialty').value.trim(), c=document.getElementById('new-group-course').value; if(!n) return window.showToast('⚠️ Название','warning'); try{await window.apiFetch('/admin/groups',{method:'POST',body:JSON.stringify({name:n,specialty:s,course:parseInt(c)})}); window.showToast('✅ Создана','success'); window.closeCreateGroupModal(); loadGroupsGrid();}catch(e){window.showToast(e.message,'error');} return false; };
window.deleteGroup = async function(name) { if(!confirm(`Удалить группу "${name}"?`)) return; try{await window.apiFetch(`/groups/${name}`,{method:'DELETE'}); window.showToast('✅ Удалена','success'); loadGroupsGrid();}catch(e){window.showToast(e.message,'error');}};