/* ==========================================================================
   apps/system/auth/iam-ui.js
   Account Settings UI for Identity and Access Permissions: device
   organizations, roles (administrator, member, guest), admin-controlled
   per-user permissions, device org lock, and instance reset trigger.
   ========================================================================== */
(function (root) {
  'use strict';

  function el(tag, className, text) {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text !== undefined && text !== null) node.textContent = String(text);
    return node;
  }

  function formatRole(role) {
    if (!role) return 'Personal';
    return role.charAt(0).toUpperCase() + role.slice(1);
  }

  function formatRoleLabel(org, roleKey) {
    if (org && org.roles && org.roles[roleKey] && org.roles[roleKey].label) {
      return org.roles[roleKey].label;
    }
    return formatRole(roleKey);
  }

  function renderRolesCard(container, iam, org, user, setStatus) {
    if (typeof iam.listRoles !== 'function') return;
    const rolesCard = el('div', 'settings-iam-card');
    rolesCard.appendChild(el('div', 'settings-iam-subtitle', 'Roles'));
    rolesCard.appendChild(el('p', 'muted-note settings-iam-note',
      'Add, edit, or delete organization roles (including Guest). At least one non-administrator role is kept for new accounts.'
    ));

    const roles = iam.listRoles(org.id);
    const nonAdminCount = roles.filter(function (r) {
      return !(r.permissions && r.permissions.manageOrg);
    }).length;

    roles.forEach(function (r) {
      const rWrap = el('div', 'settings-iam-group');
      const rHead = el('div', 'settings-iam-member-head');
      const titleWrap = el('div', 'settings-iam-org-meta');
      titleWrap.appendChild(el('strong', 'settings-iam-member-name', r.label));
      if (r.name === org.defaultRole) {
        titleWrap.appendChild(el('span', 'settings-iam-badge', 'Default'));
      }
      rHead.appendChild(titleWrap);

      const isAdminRole = r.name === 'administrator';
      const isLastNonAdmin = !(r.permissions && r.permissions.manageOrg) && nonAdminCount <= 1;
      const delBtn = el('button', 'retro-btn retro-btn-sm am-danger-btn', 'Delete');
      delBtn.type = 'button';
      delBtn.disabled = isAdminRole || isLastNonAdmin;
      if (isAdminRole) delBtn.title = 'Administrator role cannot be deleted';
      else if (isLastNonAdmin) delBtn.title = 'Keep at least one non-administrator role';
      delBtn.addEventListener('click', function () {
        try {
          iam.deleteRole(org.id, user.username, r.name);
          renderAccountIamPanel(container);
        } catch (err) {
          setStatus(err && err.message ? err.message : String(err), true);
        }
      });
      rHead.appendChild(delBtn);
      rWrap.appendChild(rHead);

      const permGrid = el('div', 'settings-iam-perms');
      iam.PERMISSION_KEYS.forEach(function (pk) {
        const lbl = el('label', 'settings-iam-perm-item');
        const cb = document.createElement('input');
        cb.type = 'checkbox';
        cb.checked = Boolean(r.permissions && r.permissions[pk]);
        if (isAdminRole && pk === 'manageOrg') {
          cb.disabled = true;
          lbl.title = 'Administrator must retain Manage Organization';
        }
        cb.addEventListener('change', function () {
          const patch = {};
          patch[pk] = cb.checked;
          try {
            iam.updateRolePermissions(org.id, user.username, r.name, patch);
            setStatus('Updated permissions for role "' + r.label + '".', false);
            renderAccountIamPanel(container);
          } catch (err) {
            cb.checked = !cb.checked;
            setStatus(err && err.message ? err.message : String(err), true);
          }
        });
        lbl.appendChild(cb);
        lbl.appendChild(el('span', null, iam.PERMISSION_LABELS[pk]));
        permGrid.appendChild(lbl);
      });
      rWrap.appendChild(permGrid);
      rolesCard.appendChild(rWrap);
    });

    // Add Role form
    const addForm = el('form', 'settings-iam-group');
    const topRow = el('div', 'settings-iam-inline-form');
    const nameInput = document.createElement('input');
    nameInput.type = 'text';
    nameInput.className = 'rc-auth-input settings-iam-input';
    nameInput.placeholder = 'New role name (e.g., Student, Editor)';
    nameInput.setAttribute('aria-label', 'New role name');
    const addBtn = el('button', 'retro-btn retro-btn-sm', 'Add Role');
    addBtn.type = 'submit';
    topRow.appendChild(nameInput);
    topRow.appendChild(addBtn);
    addForm.appendChild(topRow);

    const newPermGrid = el('div', 'settings-iam-perms');
    const newPermBoxes = {};
    iam.PERMISSION_KEYS.forEach(function (pk) {
      const lbl = el('label', 'settings-iam-perm-item');
      const cb = document.createElement('input');
      cb.type = 'checkbox';
      cb.checked = pk === 'manageSettings';
      newPermBoxes[pk] = cb;
      lbl.appendChild(cb);
      lbl.appendChild(el('span', null, iam.PERMISSION_LABELS[pk]));
      newPermGrid.appendChild(lbl);
    });
    addForm.appendChild(newPermGrid);

    addForm.addEventListener('submit', function (ev) {
      ev.preventDefault();
      const perms = {};
      iam.PERMISSION_KEYS.forEach(function (pk) {
        perms[pk] = Boolean(newPermBoxes[pk].checked);
      });
      try {
        iam.createRole(org.id, user.username, nameInput.value, perms);
        renderAccountIamPanel(container);
      } catch (err) {
        setStatus(err && err.message ? err.message : String(err), true);
      }
    });
    rolesCard.appendChild(addForm);
    container.appendChild(rolesCard);
  }

  function triggerDownload(filename, text, loginUI) {
    if (loginUI && typeof loginUI.triggerDownload === 'function') {
      loginUI.triggerDownload(filename, text);
      return;
    }
    const mime = /\.org$/i.test(String(filename || '')) ? 'text/plain;charset=utf-8' : 'application/json';
    const blob = new Blob([text], { type: mime });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(function () { URL.revokeObjectURL(url); }, 1000);
  }

  function renderImportOrgCard(container, iam, loginUI, setStatus) {
    const secureStore = root.RCSecureStore;
    const importCard = el('div', 'settings-iam-card');
    importCard.appendChild(el('div', 'settings-iam-subtitle', 'Import Locked Organization'));
    importCard.appendChild(el('p', 'muted-note settings-iam-note',
      'Import an Org-mode (.org) organization file to load organization info, policies, and selected user accounts. Importing locks this computer to that organization.'
    ));

    const fileInput = document.createElement('input');
    fileInput.type = 'file';
    fileInput.accept = '.org,.carnsi-org,.json,text/plain,application/json';
    fileInput.className = 'rc-auth-input settings-iam-input';
    fileInput.setAttribute('aria-label', 'Select organization bundle file');
    importCard.appendChild(fileInput);

    const previewBox = el('div', 'settings-iam-import-preview');
    previewBox.hidden = true;
    importCard.appendChild(previewBox);

    let pendingText = '';
    let pendingSummary = null;

    fileInput.addEventListener('change', async function () {
      pendingText = '';
      pendingSummary = null;
      previewBox.textContent = '';
      previewBox.hidden = true;
      setStatus('', false);

      const file = fileInput.files && fileInput.files[0];
      if (!file) return;
      try {
        const text = await file.text();
        const summary = iam.inspectOrgBundle(text);
        pendingText = text;
        pendingSummary = summary;

        previewBox.hidden = false;
        const top = el('div', 'settings-row');
        top.appendChild(el('strong', null, summary.orgName));
        top.appendChild(el('span', 'settings-iam-badge is-locked', 'Will Lock Device'));
        previewBox.appendChild(top);

        const metaParts = [];
        if (summary.exportedAt) metaParts.push('Exported ' + summary.exportedAt.slice(0, 10));
        if (summary.exportedBy) metaParts.push('by ' + summary.exportedBy);
        if (summary.groupCount > 0) metaParts.push(summary.groupCount + ' group(s)');
        metaParts.push(summary.policyCount + ' app override(s)');
        previewBox.appendChild(el('p', 'muted-note settings-iam-note', metaParts.join(' · ')));

        if (Array.isArray(summary.groups) && summary.groups.length > 0) {
          const gNames = summary.groups.map(function (g) {
            return g.name + ' (' + g.memberCount + ' member' + (g.memberCount === 1 ? '' : 's') + ', ' + g.appPolicyCount + ' app rule' + (g.appPolicyCount === 1 ? '' : 's') + ')';
          }).join(', ');
          previewBox.appendChild(el('p', 'muted-note settings-iam-note', 'Groups: ' + gNames));
        }

        if (summary.withoutAdmin) {
          previewBox.appendChild(el('div', 'rc-auth-warning',
            'No administrator accounts included. Users can create accounts on this computer using default role "' +
            (summary.defaultRoleLabel || summary.defaultRole) + '".'
          ));
        }

        if (summary.accounts.length === 0) {
          previewBox.appendChild(el('p', 'muted-note settings-iam-note',
            'No pre-created accounts bundled. New accounts created on this computer receive the organization\'s configured default role and permissions.'
          ));
        } else {
          const accList = el('div', 'settings-iam-export-list');
          summary.accounts.forEach(function (acc) {
            const item = el('div', 'settings-iam-export-item');
            item.appendChild(el('span', 'mono settings-iam-member-name', acc.username));
            item.appendChild(el('span', 'settings-iam-role-pill role-' + acc.role, formatRole(acc.role)));
            if (acc.hasData) {
              item.appendChild(el('span', 'muted-note', '(includes app data)'));
            }
            accList.appendChild(item);
          });
          previewBox.appendChild(accList);
        }

        previewBox.appendChild(el('div', 'rc-auth-warning',
          'Importing locks this computer to "' + summary.orgName + '". Only a full carn.si instance reset can unlock it.'
        ));

        const ackLabel = el('label', 'rc-auth-checkbox-row');
        const ackCb = document.createElement('input');
        ackCb.type = 'checkbox';
        ackLabel.appendChild(ackCb);
        ackLabel.appendChild(el('span', null, 'I understand importing this organization locks this computer to it.'));
        previewBox.appendChild(ackLabel);

        const actionRow = el('div', 'settings-iam-inline-form');
        const impBtn = el('button', 'retro-btn retro-btn-sm am-danger-btn', 'Import & Lock Computer');
        impBtn.type = 'button';
        impBtn.disabled = true;
        ackCb.addEventListener('change', function () {
          impBtn.disabled = !ackCb.checked;
        });

        async function runImport(replaceExisting) {
          impBtn.disabled = true;
          try {
            const res = await iam.importOrgBundle({
              bundleText: pendingText,
              replaceExistingProfiles: Boolean(replaceExisting),
              writeUserDataFn: function (uid, data) {
                return (secureStore && typeof secureStore.writeEncryptedUserData === 'function')
                  ? secureStore.writeEncryptedUserData(uid, data)
                  : Promise.resolve({ importedKeys: 0, importedDbs: 0 });
              }
            });
            pendingText = '';
            pendingSummary = null;
            fileInput.value = '';
            renderAccountIamPanel(container);
            const nextStatus = container.querySelector('.settings-iam-status');
            if (nextStatus) {
              nextStatus.className = 'settings-iam-status is-success';
              nextStatus.textContent = 'Imported "' + res.org.name + '" (' + res.importedAccounts + ' account(s)) and locked this computer.';
            }
          } catch (err) {
            if (err && err.code === 'PROFILE_CONFLICT' && !replaceExisting) {
              const names = Array.isArray(err.conflicts) ? err.conflicts.join(', ') : '';
              const ok = window.confirm(
                'Existing local profile(s) conflict with this organization bundle: ' + names + '.\n\n' +
                'Replace those local profile(s) with the versions in the bundle?'
              );
              if (ok) {
                await runImport(true);
                return;
              }
            }
            setStatus(err && err.message ? err.message : String(err), true);
            impBtn.disabled = !ackCb.checked;
          }
        }

        impBtn.addEventListener('click', function () {
          if (!pendingText || !ackCb.checked) return;
          runImport(false);
        });
        actionRow.appendChild(impBtn);
        previewBox.appendChild(actionRow);
      } catch (err) {
        setStatus(err && err.message ? err.message : String(err), true);
      }
    });

    container.appendChild(importCard);
  }

  function renderGroupsCard(container, iam, org, user, setStatus) {
    const groupsCard = el('div', 'settings-iam-card');
    groupsCard.appendChild(el('div', 'settings-iam-subtitle', 'Group Policies'));
    groupsCard.appendChild(el('p', 'muted-note settings-iam-note',
      'Define groups with permission and per-app overrides. Explicit Deny overrides Allow across groups; individual user overrides take highest priority.'
    ));

    const createForm = el('form', 'settings-iam-inline-form');
    const nameInput = document.createElement('input');
    nameInput.type = 'text';
    nameInput.className = 'rc-auth-input settings-iam-input';
    nameInput.placeholder = 'New group name (e.g., Students, Staff)';
    nameInput.setAttribute('aria-label', 'New group name');
    const createBtn = el('button', 'retro-btn retro-btn-sm', 'Create Group');
    createBtn.type = 'submit';
    createForm.appendChild(nameInput);
    createForm.appendChild(createBtn);
    createForm.addEventListener('submit', function (ev) {
      ev.preventDefault();
      try {
        iam.createGroup(org.id, user.username, nameInput.value);
        renderAccountIamPanel(container);
      } catch (err) {
        setStatus(err && err.message ? err.message : String(err), true);
      }
    });
    groupsCard.appendChild(createForm);

    const groups = (typeof iam.listGroups === 'function') ? iam.listGroups(org.id) : [];
    const memberKeys = Object.keys(org.members);
    const groupPermKeys = iam.GROUP_PERMISSION_KEYS || ['manageSettings', 'accessProtectedApps', 'installApps', 'exportProfiles'];

    groups.forEach(function (g) {
      const gWrap = el('div', 'settings-iam-group');
      const gHead = el('div', 'settings-iam-member-head');
      const gTitleWrap = el('div', 'settings-iam-org-meta');
      gTitleWrap.appendChild(el('strong', 'settings-iam-member-name', g.name));
      gTitleWrap.appendChild(el('span', 'settings-iam-badge', g.members.length + ' member' + (g.members.length === 1 ? '' : 's')));
      gHead.appendChild(gTitleWrap);

      const delBtn = el('button', 'retro-btn retro-btn-sm am-danger-btn', 'Delete');
      delBtn.type = 'button';
      delBtn.addEventListener('click', function () {
        try {
          iam.deleteGroup(org.id, user.username, g.id);
          renderAccountIamPanel(container);
        } catch (err) {
          setStatus(err && err.message ? err.message : String(err), true);
        }
      });
      gHead.appendChild(delBtn);
      gWrap.appendChild(gHead);

      // Members assignment checkboxes
      if (memberKeys.length > 0) {
        const memRow = el('div', 'settings-iam-perms');
        memberKeys.forEach(function (mKey) {
          const m = org.members[mKey];
          const lbl = el('label', 'settings-iam-perm-item');
          const cb = document.createElement('input');
          cb.type = 'checkbox';
          cb.checked = g.members.indexOf(mKey) !== -1;
          cb.addEventListener('change', function () {
            try {
              if (cb.checked) {
                iam.addGroupMember(org.id, user.username, g.id, m.username);
              } else {
                iam.removeGroupMember(org.id, user.username, g.id, m.username);
              }
              renderAccountIamPanel(container);
            } catch (err) {
              cb.checked = !cb.checked;
              setStatus(err && err.message ? err.message : String(err), true);
            }
          });
          lbl.appendChild(cb);
          lbl.appendChild(el('span', 'mono', m.username));
          memRow.appendChild(lbl);
        });
        gWrap.appendChild(memRow);
      }

      // Permission overrides (Inherit / Allow / Deny)
      const permGrid = el('div', 'settings-iam-group-perms');
      groupPermKeys.forEach(function (pk) {
        const pRow = el('div', 'settings-iam-group-perm-row');
        pRow.appendChild(el('span', 'muted-note', iam.PERMISSION_LABELS[pk] || pk));
        const sel = document.createElement('select');
        sel.className = 'rc-auth-input settings-iam-select';
        sel.setAttribute('aria-label', g.name + ' permission ' + (iam.PERMISSION_LABELS[pk] || pk));
        [
          { value: 'inherit', label: 'Inherit' },
          { value: 'allow', label: 'Allow' },
          { value: 'deny', label: 'Deny' }
        ].forEach(function (o) {
          const opt = document.createElement('option');
          opt.value = o.value;
          opt.textContent = o.label;
          sel.appendChild(opt);
        });
        if (g.permissions && g.permissions[pk] === true) sel.value = 'allow';
        else if (g.permissions && g.permissions[pk] === false) sel.value = 'deny';
        else sel.value = 'inherit';
        sel.addEventListener('change', function () {
          const patch = {};
          if (sel.value === 'allow') patch[pk] = true;
          else if (sel.value === 'deny') patch[pk] = false;
          else patch[pk] = null;
          try {
            iam.updateGroupPermissions(org.id, user.username, g.id, patch);
            setStatus('Updated permission override for "' + g.name + '".', false);
          } catch (err) {
            setStatus(err && err.message ? err.message : String(err), true);
            renderAccountIamPanel(container);
          }
        });
        pRow.appendChild(sel);
        permGrid.appendChild(pRow);
      });
      gWrap.appendChild(permGrid);

      // App policy rules
      const ruleSlugs = Object.keys(g.appPolicies || {}).sort();
      if (ruleSlugs.length > 0) {
        const rulesList = el('div', 'settings-iam-app-rule-list');
        ruleSlugs.forEach(function (slugKey) {
          const mode = g.appPolicies[slugKey];
          const chip = el('span', 'settings-iam-app-rule-chip ' + (mode === 'deny' ? 'is-denied' : 'is-allowed'));
          chip.appendChild(el('span', 'mono', slugKey + ': ' + (mode === 'deny' ? 'Deny' : 'Allow')));
          const rm = el('button', 'settings-iam-rule-rm', '×');
          rm.type = 'button';
          rm.title = 'Remove rule for ' + slugKey;
          rm.setAttribute('aria-label', 'Remove rule for ' + slugKey);
          rm.addEventListener('click', function () {
            try {
              iam.setGroupAppAccess(org.id, user.username, g.id, slugKey, 'inherit');
              renderAccountIamPanel(container);
            } catch (err) {
              setStatus(err && err.message ? err.message : String(err), true);
            }
          });
          chip.appendChild(rm);
          rulesList.appendChild(chip);
        });
        gWrap.appendChild(rulesList);
      }

      const ruleForm = el('form', 'settings-iam-inline-form');
      const slugInput = document.createElement('input');
      slugInput.type = 'text';
      slugInput.className = 'rc-auth-input settings-iam-input';
      slugInput.placeholder = 'App slug (e.g., pinball, marketplace)';
      slugInput.setAttribute('aria-label', 'App slug for ' + g.name);
      const modeSel = document.createElement('select');
      modeSel.className = 'rc-auth-input settings-iam-select';
      modeSel.setAttribute('aria-label', 'Access mode for app rule');
      [
        { value: 'deny', label: 'Deny' },
        { value: 'allow', label: 'Allow' }
      ].forEach(function (o) {
        const opt = document.createElement('option');
        opt.value = o.value;
        opt.textContent = o.label;
        modeSel.appendChild(opt);
      });
      const addRuleBtn = el('button', 'retro-btn retro-btn-sm', 'Add App Rule');
      addRuleBtn.type = 'submit';
      ruleForm.appendChild(slugInput);
      ruleForm.appendChild(modeSel);
      ruleForm.appendChild(addRuleBtn);
      ruleForm.addEventListener('submit', function (ev) {
        ev.preventDefault();
        try {
          iam.setGroupAppAccess(org.id, user.username, g.id, slugInput.value, modeSel.value);
          renderAccountIamPanel(container);
        } catch (err) {
          setStatus(err && err.message ? err.message : String(err), true);
        }
      });
      gWrap.appendChild(ruleForm);

      groupsCard.appendChild(gWrap);
    });

    container.appendChild(groupsCard);
  }

  function renderExportOrgCard(container, iam, org, user, profilesApi, loginUI, setStatus) {
    const secureStore = root.RCSecureStore;
    const localMap = Object.create(null);
    if (profilesApi && typeof profilesApi.listProfiles === 'function') {
      profilesApi.listProfiles().forEach(function (p) {
        if (p && p.username_lc) localMap[p.username_lc] = p;
      });
    }

    const exportCard = el('div', 'settings-iam-card');
    exportCard.appendChild(el('div', 'settings-iam-subtitle', 'Export Organization'));
    exportCard.appendChild(el('p', 'muted-note settings-iam-note',
      'Download an Org-mode (.org) document containing organization info, policies, selected groups, and selected user accounts for another computer.'
    ));

    const listWrap = el('div', 'settings-iam-export-list');
    const checkboxes = [];
    Object.keys(org.members).forEach(function (mKey) {
      const m = org.members[mKey];
      const hasLocal = Boolean(localMap[mKey]);
      const row = el('label', 'settings-iam-export-item');
      const cb = document.createElement('input');
      cb.type = 'checkbox';
      cb.value = m.username;
      cb.checked = hasLocal;
      cb.disabled = !hasLocal;
      checkboxes.push(cb);
      row.appendChild(cb);
      row.appendChild(el('span', 'mono settings-iam-member-name', m.username + (m.username_lc === user.username_lc ? ' (you)' : '')));
      row.appendChild(el('span', 'settings-iam-role-pill role-' + m.role, formatRole(m.role)));
      if (!hasLocal) {
        row.appendChild(el('span', 'muted-note', '(no local profile)'));
      }
      listWrap.appendChild(row);
    });
    exportCard.appendChild(listWrap);

    const groups = (typeof iam.listGroups === 'function') ? iam.listGroups(org.id) : [];
    const groupCheckboxes = [];
    if (groups.length > 0) {
      exportCard.appendChild(el('div', 'muted-note settings-iam-note', 'Groups to include in this locked instance:'));
      const gListWrap = el('div', 'settings-iam-export-list');
      groups.forEach(function (g) {
        const row = el('label', 'settings-iam-export-item');
        const cb = document.createElement('input');
        cb.type = 'checkbox';
        cb.value = g.id;
        cb.checked = true;
        groupCheckboxes.push(cb);
        row.appendChild(cb);
        row.appendChild(el('span', 'settings-iam-member-name', g.name));
        const appRuleCount = Object.keys(g.appPolicies || {}).length;
        row.appendChild(el('span', 'muted-note', '(' + g.members.length + ' member(s), ' + appRuleCount + ' app rule(s))'));
        gListWrap.appendChild(row);
      });
      exportCard.appendChild(gListWrap);
    }

    const dataRow = el('label', 'rc-auth-checkbox-row');
    const includeDataCb = document.createElement('input');
    includeDataCb.type = 'checkbox';
    dataRow.appendChild(includeDataCb);
    dataRow.appendChild(el('span', null, 'Include encrypted app data for selected accounts'));
    exportCard.appendChild(dataRow);

    const expBtns = el('div', 'settings-iam-inline-form');
    const expBtn = el('button', 'retro-btn retro-btn-sm am-primary-btn', 'Export Org (.org)');
    expBtn.type = 'button';
    const expNoAdminBtn = el('button', 'retro-btn retro-btn-sm', 'Export Locked .org Without Admin');
    expNoAdminBtn.type = 'button';

    async function runOrgExport(withoutAdmin, btnEl) {
      const selected = checkboxes
        .filter(function (cb) {
          if (!cb.checked || cb.disabled) return false;
          if (withoutAdmin) {
            const uKey = String(cb.value || '').trim().toLowerCase();
            const m = org.members[uKey];
            if (m && m.permissions && m.permissions.manageOrg) return false;
          }
          return true;
        })
        .map(function (cb) { return cb.value; });
      if (!withoutAdmin && selected.length === 0) {
        setStatus('Select at least one local account to export.', true);
        return;
      }
      const selectedGroups = groupCheckboxes
        .filter(function (cb) { return cb.checked; })
        .map(function (cb) { return cb.value; });
      btnEl.disabled = true;
      try {
        const res = await iam.exportOrgBundle({
          orgId: org.id,
          actorUsername: user.username,
          usernames: selected,
          groupIds: groups.length > 0 ? selectedGroups : undefined,
          withoutAdmin: withoutAdmin,
          includeData: includeDataCb.checked,
          collectUserDataFn: function (uid) {
            return (secureStore && typeof secureStore.collectEncryptedUserData === 'function')
              ? secureStore.collectEncryptedUserData(uid)
              : Promise.resolve({ localStorage: {}, indexedDB: {} });
          }
        });
        triggerDownload(res.filename, res.text, loginUI);
        setStatus(
          withoutAdmin
            ? ('Exported locked no-admin "' + res.filename + '" (' + res.accountCount + ' account(s), ' +
               (res.groupCount || 0) + ' group(s)). New accounts use default role "' +
               formatRoleLabel(org, org.defaultRole) + '".')
            : ('Exported "' + res.filename + '" (' + res.accountCount + ' account(s), ' +
               (res.groupCount || 0) + ' group(s), ' + res.policyCount + ' app override(s)).'),
          false
        );
      } catch (err) {
        setStatus(err && err.message ? err.message : String(err), true);
      } finally {
        btnEl.disabled = false;
      }
    }

    expBtn.addEventListener('click', function () { runOrgExport(false, expBtn); });
    expNoAdminBtn.addEventListener('click', function () { runOrgExport(true, expNoAdminBtn); });
    expBtns.appendChild(expBtn);
    expBtns.appendChild(expNoAdminBtn);
    exportCard.appendChild(expBtns);
    container.appendChild(exportCard);
  }

  function renderAccountIamPanel(container) {
    if (!container) return;
    container.textContent = '';

    const iam = root.RCIAM;
    const session = root.RCSession;
    const profilesApi = root.RCProfiles;
    const loginUI = root.RCLoginUI;

    if (!iam || !session) {
      container.appendChild(el('span', 'muted-note', 'Identity and Access Permissions module unavailable.'));
      return;
    }

    const user = session.getCurrentUser();
    const lock = iam.getDeviceLock();
    const allOrgs = iam.listOrgs();
    const isUnlinkedDevice = allOrgs.length === 0 && !lock;

    const status = el('div', 'settings-iam-status');
    status.setAttribute('aria-live', 'polite');

    function setStatus(msg, isErr) {
      status.className = 'settings-iam-status' + (isErr ? ' is-error' : ' is-success');
      status.textContent = msg || '';
    }

    // Header + device lock badge
    const header = el('div', 'settings-iam-header');
    header.appendChild(el('strong', 'settings-section-title', 'Organization & Access Permissions'));
    const badge = el(
      'span',
      'settings-iam-badge' + (lock ? ' is-locked' : ''),
      lock ? ('Locked to ' + lock.orgName) : 'Device Unlocked'
    );
    header.appendChild(badge);
    container.appendChild(header);

    if (!user) {
      if (isUnlinkedDevice) {
        container.appendChild(el('p', 'muted-note settings-iam-note',
          'This computer is not linked to an organization. Import a locked organization bundle below, or sign in to create a new organization.'
        ));
        renderImportOrgCard(container, iam, loginUI, setStatus);
      } else {
        container.appendChild(el('p', 'muted-note settings-iam-note',
          lock
            ? ('This computer is locked to "' + lock.orgName + '". Sign in as a member to view or manage organization settings.')
            : 'Sign in to manage organization settings and access permissions.'
        ));
      }
      if (loginUI && typeof loginUI.requireAuthModal === 'function') {
        const signInRow = el('div', 'settings-iam-inline-form');
        const signInBtn = el('button', 'retro-btn retro-btn-sm', 'Sign In...');
        signInBtn.type = 'button';
        signInBtn.addEventListener('click', function () {
          loginUI.requireAuthModal({ appTitle: 'Organization Settings' }).then(function (ok) {
            if (ok) renderAccountIamPanel(container);
          });
        });
        signInRow.appendChild(signInBtn);
        container.appendChild(signInRow);
      }
      container.appendChild(status);

      const resetRow = el('div', 'settings-row settings-iam-reset-row');
      resetRow.appendChild(el('span', 'muted-note', 'Wipe all accounts, orgs, lock & caches:'));
      const resetBtn = el('button', 'retro-btn retro-btn-sm am-danger-btn', 'Reset carn.si Instance...');
      resetBtn.type = 'button';
      resetBtn.addEventListener('click', function () {
        if (loginUI && typeof loginUI.showResetInstanceModal === 'function') {
          loginUI.showResetInstanceModal();
        }
      });
      resetRow.appendChild(resetBtn);
      container.appendChild(resetRow);
      return;
    }

    const ctx = iam.getEffectiveContext(user.username);
    const userOrgs = iam.getUserOrgs(user.username);

    // Not in an organization yet (and device unlocked)
    if (!ctx.org) {
      container.appendChild(el('p', 'muted-note settings-iam-note',
        'No organization is active for "' + user.username + '". Create or join an organization on this device to manage roles and permissions.'
      ));

      if (isUnlinkedDevice) {
        renderImportOrgCard(container, iam, loginUI, setStatus);
      }

      // Create org form
      const createCard = el('div', 'settings-iam-card');
      createCard.appendChild(el('div', 'settings-iam-subtitle', 'Create Organization on This Device'));
      const createForm = el('form', 'settings-iam-inline-form');
      const nameInput = document.createElement('input');
      nameInput.type = 'text';
      nameInput.className = 'rc-auth-input settings-iam-input';
      nameInput.placeholder = 'Organization name';
      nameInput.setAttribute('aria-label', 'Organization name');
      const defRole = document.createElement('select');
      defRole.className = 'rc-auth-input settings-iam-select';
      defRole.setAttribute('aria-label', 'Default role for new members');
      [
        { value: 'member', label: 'Default: Member' },
        { value: 'guest', label: 'Default: Guest' }
      ].forEach(function (o) {
        const opt = document.createElement('option');
        opt.value = o.value;
        opt.textContent = o.label;
        defRole.appendChild(opt);
      });
      const createBtn = el('button', 'retro-btn retro-btn-sm', 'Create Org');
      createBtn.type = 'submit';
      createForm.appendChild(nameInput);
      createForm.appendChild(defRole);
      createForm.appendChild(createBtn);
      createForm.addEventListener('submit', function (ev) {
        ev.preventDefault();
        try {
          iam.createOrg(nameInput.value, user.username, { defaultRole: defRole.value });
          renderAccountIamPanel(container);
        } catch (err) {
          setStatus(err && err.message ? err.message : String(err), true);
        }
      });
      createCard.appendChild(createForm);
      container.appendChild(createCard);

      // Join existing org form
      if (allOrgs.length > 0) {
        const joinCard = el('div', 'settings-iam-card');
        joinCard.appendChild(el('div', 'settings-iam-subtitle', 'Join Existing Organization'));
        const joinRow = el('div', 'settings-iam-inline-form');
        const joinSel = document.createElement('select');
        joinSel.className = 'rc-auth-input settings-iam-select';
        joinSel.setAttribute('aria-label', 'Select organization to join');
        allOrgs.forEach(function (o) {
          const opt = document.createElement('option');
          opt.value = o.id;
          opt.textContent = o.name + ' (default: ' + o.defaultRole + ')';
          joinSel.appendChild(opt);
        });
        const joinBtn = el('button', 'retro-btn retro-btn-sm', 'Join');
        joinBtn.type = 'button';
        joinBtn.addEventListener('click', function () {
          try {
            iam.joinOrg(joinSel.value, user.username);
            renderAccountIamPanel(container);
          } catch (err) {
            setStatus(err && err.message ? err.message : String(err), true);
          }
        });
        joinRow.appendChild(joinSel);
        joinRow.appendChild(joinBtn);
        joinCard.appendChild(joinRow);
        container.appendChild(joinCard);
      }
    } else {
      const org = ctx.org;
      const isAdmin = Boolean(ctx.permissions && ctx.permissions.manageOrg);
      const isThisOrgLocked = Boolean(lock && lock.orgId === org.id);

      // Active org bar
      const orgBar = el('div', 'settings-iam-card');
      const orgTop = el('div', 'settings-row');
      const orgTitleWrap = el('div', 'settings-iam-org-meta');
      orgTitleWrap.appendChild(el('strong', null, org.name));
      orgTitleWrap.appendChild(el('span', 'settings-iam-role-pill role-' + ctx.role, formatRole(ctx.role)));
      orgTop.appendChild(orgTitleWrap);

      if (!lock && userOrgs.length > 1) {
        const switcher = document.createElement('select');
        switcher.className = 'rc-auth-input settings-iam-select';
        switcher.setAttribute('aria-label', 'Active organization');
        userOrgs.forEach(function (entry) {
          const opt = document.createElement('option');
          opt.value = entry.org.id;
          opt.textContent = entry.org.name + ' (' + formatRole(entry.membership.role) + ')';
          switcher.appendChild(opt);
        });
        switcher.value = org.id;
        switcher.addEventListener('change', function () {
          try {
            iam.setActiveOrgForUser(user.username, switcher.value);
            renderAccountIamPanel(container);
          } catch (err) {
            setStatus(err && err.message ? err.message : String(err), true);
          }
        });
        orgTop.appendChild(switcher);
      }
      orgBar.appendChild(orgTop);

      if (isAdmin) {
        // Admin: default role for new members
        const defRow = el('div', 'settings-row settings-iam-subrow');
        defRow.appendChild(el('span', 'muted-note', 'Default role for new accounts/joins:'));
        const defSel = document.createElement('select');
        defSel.className = 'rc-auth-input settings-iam-select';
        defSel.setAttribute('aria-label', 'Default role for new members');
        const orgRolesList = (typeof iam.listRoles === 'function') ? iam.listRoles(org.id) : [];
        const nonAdminRoles = orgRolesList.filter(function (r) { return !(r.permissions && r.permissions.manageOrg); });
        (nonAdminRoles.length > 0 ? nonAdminRoles : [{ name: 'member', label: 'Member' }]).forEach(function (r) {
          const opt = document.createElement('option');
          opt.value = r.name;
          opt.textContent = r.label;
          defSel.appendChild(opt);
        });
        defSel.value = org.defaultRole;
        defSel.addEventListener('change', function () {
          try {
            iam.updateOrgSettings(org.id, user.username, { defaultRole: defSel.value });
            setStatus('Updated default role to ' + formatRoleLabel(org, defSel.value) + '.', false);
          } catch (err) {
            setStatus(err && err.message ? err.message : String(err), true);
            defSel.value = org.defaultRole;
          }
        });
        defRow.appendChild(defSel);
        orgBar.appendChild(defRow);
      }
      container.appendChild(orgBar);

      if (isAdmin) {
        // Member list with role + per-permission controls
        const membersCard = el('div', 'settings-iam-card');
        membersCard.appendChild(el('div', 'settings-iam-subtitle', 'Members & Permissions'));

        const memberKeys = Object.keys(org.members);
        const managerCount = memberKeys.filter(function (k) {
          return org.members[k].permissions && org.members[k].permissions.manageOrg;
        }).length;

        memberKeys.forEach(function (mKey) {
          const m = org.members[mKey];
          const mRow = el('div', 'settings-iam-member');
          const mHead = el('div', 'settings-iam-member-head');
          mHead.appendChild(el('span', 'mono settings-iam-member-name', m.username + (m.username_lc === user.username_lc ? ' (you)' : '')));

          const mCtrls = el('div', 'settings-iam-member-ctrls');
          const roleSel = document.createElement('select');
          roleSel.className = 'rc-auth-input settings-iam-select';
          roleSel.setAttribute('aria-label', 'Role for ' + m.username);
          const availRoles = (typeof iam.listRoles === 'function') ? iam.listRoles(org.id) : iam.ROLES.map(function (r) { return { name: r, label: formatRole(r) }; });
          availRoles.forEach(function (r) {
            const opt = document.createElement('option');
            opt.value = r.name;
            opt.textContent = r.label;
            roleSel.appendChild(opt);
          });
          roleSel.value = m.role;
          roleSel.addEventListener('change', function () {
            try {
              iam.updateMemberRole(org.id, user.username, m.username, roleSel.value);
              renderAccountIamPanel(container);
            } catch (err) {
              setStatus(err && err.message ? err.message : String(err), true);
              roleSel.value = m.role;
            }
          });

          const rmBtn = el('button', 'retro-btn retro-btn-sm am-danger-btn', 'Remove');
          rmBtn.type = 'button';
          const isLastMgr = m.permissions.manageOrg && managerCount <= 1;
          rmBtn.disabled = isLastMgr;
          if (isLastMgr) rmBtn.title = 'Cannot remove the last administrator';
          rmBtn.addEventListener('click', function () {
            try {
              iam.removeMember(org.id, user.username, m.username);
              renderAccountIamPanel(container);
            } catch (err) {
              setStatus(err && err.message ? err.message : String(err), true);
            }
          });

          mCtrls.appendChild(roleSel);
          mCtrls.appendChild(rmBtn);
          mHead.appendChild(mCtrls);
          mRow.appendChild(mHead);

          const permGrid = el('div', 'settings-iam-perms');
          iam.PERMISSION_KEYS.forEach(function (pk) {
            const lbl = el('label', 'settings-iam-perm-item');
            const cb = document.createElement('input');
            cb.type = 'checkbox';
            cb.checked = Boolean(m.permissions[pk]);
            if (pk === 'manageOrg' && isLastMgr) {
              cb.disabled = true;
              lbl.title = 'Cannot revoke from the last administrator';
            }
            cb.addEventListener('change', function () {
              const patch = {};
              patch[pk] = cb.checked;
              try {
                iam.updateMemberPermissions(org.id, user.username, m.username, patch);
                renderAccountIamPanel(container);
              } catch (err) {
                cb.checked = !cb.checked;
                setStatus(err && err.message ? err.message : String(err), true);
              }
            });
            lbl.appendChild(cb);
            lbl.appendChild(el('span', null, iam.PERMISSION_LABELS[pk]));
            permGrid.appendChild(lbl);
          });
          mRow.appendChild(permGrid);
          membersCard.appendChild(mRow);
        });

        // Add device profile to org
        if (profilesApi && typeof profilesApi.listProfiles === 'function') {
          const available = profilesApi.listProfiles().filter(function (p) {
            return !org.members[p.username_lc];
          });
          if (available.length > 0) {
            const addRow = el('div', 'settings-iam-inline-form settings-iam-add-row');
            const profSel = document.createElement('select');
            profSel.className = 'rc-auth-input settings-iam-select';
            profSel.setAttribute('aria-label', 'Device profile to add');
            available.forEach(function (p) {
              const opt = document.createElement('option');
              opt.value = p.username;
              opt.textContent = p.username;
              profSel.appendChild(opt);
            });
            const addRoleSel = document.createElement('select');
            addRoleSel.className = 'rc-auth-input settings-iam-select';
            addRoleSel.setAttribute('aria-label', 'Role for added member');
            const availAddRoles = (typeof iam.listRoles === 'function') ? iam.listRoles(org.id) : iam.ROLES.map(function (r) { return { name: r, label: formatRole(r) }; });
            availAddRoles.forEach(function (r) {
              const opt = document.createElement('option');
              opt.value = r.name;
              opt.textContent = r.label;
              addRoleSel.appendChild(opt);
            });
            addRoleSel.value = org.defaultRole;
            const addBtn = el('button', 'retro-btn retro-btn-sm', 'Add Profile');
            addBtn.type = 'button';
            addBtn.addEventListener('click', function () {
              try {
                iam.addMember(org.id, user.username, profSel.value, addRoleSel.value);
                renderAccountIamPanel(container);
              } catch (err) {
                setStatus(err && err.message ? err.message : String(err), true);
              }
            });
            addRow.appendChild(profSel);
            addRow.appendChild(addRoleSel);
            addRow.appendChild(addBtn);
            membersCard.appendChild(addRow);
          }
        }
        container.appendChild(membersCard);

        // Roles management card
        renderRolesCard(container, iam, org, user, setStatus);

        // Group Policies card
        renderGroupsCard(container, iam, org, user, setStatus);

        // Export Locked Organization card
        renderExportOrgCard(container, iam, org, user, profilesApi, loginUI, setStatus);

        // Device Organization Lock panel
        const lockCard = el('div', 'settings-iam-card');
        lockCard.appendChild(el('div', 'settings-iam-subtitle', 'Device Organization Lock'));
        if (isThisOrgLocked) {
          lockCard.appendChild(el('div', 'rc-auth-warning',
            'This computer is locked to "' + org.name + '". It cannot be unlocked without resetting the entire carn.si website instance.'
          ));
        } else if (lock) {
          lockCard.appendChild(el('p', 'muted-note settings-iam-note',
            'This computer is already locked to "' + lock.orgName + '".'
          ));
        } else {
          lockCard.appendChild(el('p', 'muted-note settings-iam-note',
            'Locking this computer restricts sign-in to members of "' + org.name + '". This can only be undone by resetting the whole carn.si instance.'
          ));
          const lockStartBtn = el('button', 'retro-btn retro-btn-sm am-danger-btn', 'Lock Computer to ' + org.name + '...');
          lockStartBtn.type = 'button';
          const confirmWrap = el('div', 'settings-iam-confirm');
          confirmWrap.hidden = true;
          const ackLabel = el('label', 'rc-auth-checkbox-row');
          const ackCb = document.createElement('input');
          ackCb.type = 'checkbox';
          ackLabel.appendChild(ackCb);
          ackLabel.appendChild(el('span', null, 'I understand only a full carn.si instance reset unlocks this computer.'));
          const confirmBtns = el('div', 'settings-iam-inline-form');
          const doLockBtn = el('button', 'retro-btn retro-btn-sm am-danger-btn', 'Confirm Device Lock');
          doLockBtn.type = 'button';
          doLockBtn.disabled = true;
          const cancelLockBtn = el('button', 'retro-btn retro-btn-sm', 'Cancel');
          cancelLockBtn.type = 'button';
          ackCb.addEventListener('change', function () {
            doLockBtn.disabled = !ackCb.checked;
          });
          lockStartBtn.addEventListener('click', function () {
            lockStartBtn.hidden = true;
            confirmWrap.hidden = false;
          });
          cancelLockBtn.addEventListener('click', function () {
            ackCb.checked = false;
            doLockBtn.disabled = true;
            confirmWrap.hidden = true;
            lockStartBtn.hidden = false;
          });
          doLockBtn.addEventListener('click', function () {
            if (!ackCb.checked) return;
            try {
              iam.lockDeviceToOrg(org.id, user.username);
              renderAccountIamPanel(container);
            } catch (err) {
              setStatus(err && err.message ? err.message : String(err), true);
            }
          });
          confirmBtns.appendChild(doLockBtn);
          confirmBtns.appendChild(cancelLockBtn);
          confirmWrap.appendChild(ackLabel);
          confirmWrap.appendChild(confirmBtns);
          lockCard.appendChild(lockStartBtn);
          lockCard.appendChild(confirmWrap);
        }
        container.appendChild(lockCard);

        // Delete organization (only when not locked to it)
        if (!isThisOrgLocked) {
          const delRow = el('div', 'settings-row');
          const delOrgBtn = el('button', 'retro-btn retro-btn-sm am-danger-btn', 'Delete Organization');
          delOrgBtn.type = 'button';
          delOrgBtn.addEventListener('click', function () {
            try {
              iam.deleteOrg(org.id, user.username);
              renderAccountIamPanel(container);
            } catch (err) {
              setStatus(err && err.message ? err.message : String(err), true);
            }
          });
          delRow.appendChild(el('span', 'muted-note', 'Removes org membership rules from this device.'));
          delRow.appendChild(delOrgBtn);
          container.appendChild(delRow);
        }
      } else {
        // Non-admin read-only permissions view
        const roCard = el('div', 'settings-iam-card');
        roCard.appendChild(el('div', 'settings-iam-subtitle', 'Your Permissions'));
        roCard.appendChild(el('p', 'muted-note settings-iam-note',
          'Controlled by organization administrators and group policies.'
        ));
        if (Array.isArray(ctx.groups) && ctx.groups.length > 0) {
          roCard.appendChild(el('p', 'muted-note settings-iam-note',
            'Groups: ' + ctx.groups.map(function (g) { return g.name; }).join(', ')
          ));
        }
        const list = el('div', 'settings-iam-perms');
        iam.PERMISSION_KEYS.forEach(function (pk) {
          const allowed = Boolean(ctx.permissions[pk]);
          list.appendChild(el('span', 'settings-iam-ro-perm' + (allowed ? ' is-on' : ''),
            (allowed ? '✓ ' : '✗ ') + iam.PERMISSION_LABELS[pk]
          ));
        });
        roCard.appendChild(list);

        const leaveRow = el('div', 'settings-row settings-iam-subrow');
        const leaveBtn = el('button', 'retro-btn retro-btn-sm', 'Leave Organization');
        leaveBtn.type = 'button';
        leaveBtn.disabled = Boolean(lock);
        if (lock) leaveBtn.title = 'Cannot leave while device is locked to this organization';
        leaveBtn.addEventListener('click', function () {
          try {
            iam.removeMember(org.id, user.username, user.username);
            renderAccountIamPanel(container);
          } catch (err) {
            setStatus(err && err.message ? err.message : String(err), true);
          }
        });
        leaveRow.appendChild(el('span', 'muted-note', lock ? 'Locked on this computer.' : ''));
        leaveRow.appendChild(leaveBtn);
        roCard.appendChild(leaveRow);
        container.appendChild(roCard);
      }
    }

    container.appendChild(status);

    // Instance Reset footer
    const resetRow = el('div', 'settings-row settings-iam-reset-row');
    resetRow.appendChild(el('span', 'muted-note', 'Wipe all accounts, orgs, lock & caches:'));
    const resetBtn = el('button', 'retro-btn retro-btn-sm am-danger-btn', 'Reset carn.si Instance...');
    resetBtn.type = 'button';
    resetBtn.addEventListener('click', function () {
      if (loginUI && typeof loginUI.showResetInstanceModal === 'function') {
        loginUI.showResetInstanceModal();
      }
    });
    resetRow.appendChild(resetBtn);
    container.appendChild(resetRow);
  }

  root.RCIAMUI = {
    renderAccountIamPanel: renderAccountIamPanel
  };
})(typeof window !== 'undefined' ? window : globalThis);
