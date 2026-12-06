(() => {
      // FIG TRA §20. All amounts are single-judge tenths.
      const elementCap = 5;
      const ruleGroups = [
        ['Arm and hand form', 1, [
          ['spread', 'Arms spread to stop twist', [1]],
          ['elbows-away', 'Elbows away from trunk', [1]],
          ['bent-elbows', 'Bent elbows when required straight', [1]],
          ['grip', 'Hands behind knees in tuck', [1]]
        ]],
        ['Leg and foot form', 5, [
          ['bent-knees', 'Bent knees in pike or straight', [1,2]],
          ['feet', 'Feet apart', [1]],
          ['knees', 'Knees apart', [1]],
          ['toes', 'Toes unpointed', [1]]
        ]],
        ['Opening and twist finish', Infinity, [
          ['opening', 'Late or incomplete opening', [1,2,3]],
          ['pike-down', 'Pike-down after opening', [1,2]],
          ['twist-contact', 'Twist continues to bed contact', [3]]
        ]]
      ];
      const landingRules = [['Final landing', 10, [
        ['clean','Clean finish',[0]],
        ['out-bounce','Uncontrolled out-bounce',[1]],
        ['on-bed','Instability on the bed',[1,2]],
        ['hands','Hands on bed / other contact',[5]],
        ['fall','Fall, outside bed, or extra element',[10]]
      ]]];
      const legacyInstability = ['instability','Previously saved combined instability',[1,2,3]];
      const airborneDeductions = new Set(['opening','pike-down','twist-contact']);
      const hdRule = ['hd', 'HD deduction', [1,2,3]];
      const executionRules = ruleGroups.flatMap(group => group[2]);
      const skillRules = [...executionRules, hdRule];
      const confirmationIds = [...skillRules.map(([id]) => id),'tof'];

      function needsExecutionReview(id, check) {
        return airborneDeductions.has(id) && check != null && !Number.isFinite(check.amount);
      }

      const difficultyText = value => value == null ? '—' : '~' + value.toFixed(1);

      function displayedDifficulty({value, status}, elementValue) {
        return status === 'after_interruption' && Number.isFinite(elementValue)
          ? 'Element DD ' + difficultyText(elementValue)
          : 'DD ' + difficultyText(value);
      }

      function elementDeduction(amountFor) {
        const openingTooLate = amountFor('opening') === 3;
        const total = ruleGroups.reduce((sum, [, cap, rules]) => {
          const subtotal = rules.reduce((points, [id]) => points + (id === 'pike-down' && openingTooLate ? 0 : amountFor(id)), 0);
          return sum + Math.min(cap, subtotal);
        }, 0);
        return Math.min(elementCap, total);
      }

      function landingDeduction(choices) {
        if (!Object.keys(choices).length) return null;
        const instability = choices.instability ?? ((choices['out-bounce'] ?? 0) + (choices['on-bed'] ?? 0));
        return Math.max(instability, choices.hands ?? 0, choices.fall ?? 0);
      }

      function landingScoreAdjustment(choices, completeExercise, executionComplete) {
        return completeExercise && executionComplete ? 2 * (landingDeduction(choices) ?? 0) : 0;
      }

      function restoreLandingChoices(saved) {
        const old = saved.landingChoice;
        const choices = saved.landingChoices ?? (old ? {[old.id]:old.amount} : {});
        return Object.fromEntries([...landingRules[0][2],legacyInstability].flatMap(([id,,amounts]) =>
          amounts.includes(choices[id]) ? [[id,choices[id]]] : []));
      }

      function restoreSkillDeductions(saved, index, executionReviewRevision) {
        const staleExecution = executionReviewRevision != null && saved.executionReviewRevision !== executionReviewRevision;
        const values = saved.edits[index];
        const checks = saved.confirmations?.[index];
        const editRules = staleExecution ? [hdRule] : skillRules;
        const reviewIds = staleExecution ? ['hd','tof'] : confirmationIds;
        return {
          edits:Object.fromEntries(editRules.flatMap(([id,,amounts]) =>
            values?.[id] === 0 || amounts.includes(values?.[id]) ? [[id,values[id]]] : [])),
          confirmations:Object.fromEntries(reviewIds.flatMap(id =>
            typeof checks?.[id] === 'boolean' ? [[id,checks[id]]] : [])),
        };
      }

      if (typeof module !== 'undefined' && module.exports) {
        module.exports = {elementDeduction, landingDeduction, landingScoreAdjustment, restoreLandingChoices,
          needsExecutionReview, displayedDifficulty, restoreSkillDeductions};
        return;
      }

      const root = document.getElementById('judging-two-cameras');
      const find = selector => root.querySelector(selector);

      const data = routineData;
      const demo = window.liamDemo;
      let demoState = {};
      try { demoState = demo.read(); }
      catch { /* The visitor can still judge without browser storage. */ }
      const attempt = demoState.attempt;
      let computerScoring = demoState.computerScoring === true;
      const routineMode = find('#routine-mode');
      function updateMode() {
        routineMode.textContent = 'Liam Varsities Routine · ' +
          (computerScoring ? 'Computer estimates added' : 'Manual judging');
      }
      updateMode();
      const {samples, notations, analysisChecks, angles:anglesByFrame, frameTimes, duration, finalSplit} = data;
      const executionReviewRevision = data.executionReviewRevision ?? null;
      const routineDifficulty = data.routineDifficulty;
      const notationShapes = {o:'tuck', '<':'pike', '/':'straight'};
      const notApplicable = {amount:0, notApplicable:true};
      const applicabilityChecks = notations.map((notation,index) => {
        const checks = {};
        for (const [id, label] of Object.entries(analysisChecks?.[index] ?? {})) {
          if (label === 'Analysis · not applicable') checks[id] = notApplicable;
        }
        const shape = notation?.shape ?? notationShapes[notation?.code?.slice(-1)];
        if (shape === 'tuck') checks['bent-knees'] = notApplicable;
        if (['pike','straight','straddle'].includes(shape)) checks.grip = notApplicable;
        if (shape === 'straight' || notation?.openingNotApplicable) {
          checks.opening = notApplicable;
          checks['pike-down'] = notApplicable;
        }
        if (notation?.twistConfirmedZero || notation?.twistSupportedZero) {
          checks.spread = notApplicable;
          checks['twist-contact'] = notApplicable;
        }
        return checks;
      });
      const skillTitle = index => notations[index]?.contactLabel ?? notations[index]?.shapeLabel ?? notations[index]?.code ?? '—';
      const notationStatus = (index, {compact = false} = {}) => {
        const notation = notations[index];
        if (notation?.shapeLabel) return 'Shape estimate';
        if (notation?.twistConflict) return 'Twist needs review';
        if (!notation?.code && !notation?.contactLabel) return compact ? null : 'Code unavailable';
        if (notation.twistReviewed) return 'Twist confirmed';
        if (notation.twistConfirmedZero) return 'Zero twist confirmed';
        if (notation.twistAssumedZero) return compact ? null : 'Zero twist assumed';
        return compact ? 'Estimate' : 'Estimate · needs review';
      };
      const ddCredit = index => routineDifficulty?.elements[index] ?? {value:samples[index][2], status:'credited'};
      const displayedDD = index => displayedDifficulty(ddCredit(index), samples[index][2]);
      const ddStatus = {repeat:'Repeat · 0 DD', capped:'DD capped', not_counted:'DD excluded for this exercise',
        review:'Review DD', interruption:'Interruption', after_interruption:'After interruption', prohibited:'Prohibited element'};
      const skillGroups = [...ruleGroups, ['Horizontal displacement (HD)', Infinity, [hdRule]]];
      const edits = samples.map(() => ({}));
      const confirmations = samples.map(() => ({}));
      const manualTof = samples.map(() => null);
      let landingChoices = {};
      const completeExercise = samples.length === 10 && routineDifficulty?.interruptedAt == null && !routineDifficulty?.disqualified;
      const requestedSkill = Number(new URLSearchParams(location.search).get('skill'));
      let selected = Number.isInteger(requestedSkill) && requestedSkill >= 1 && requestedSkill <= samples.length ? requestedSkill-1 : 0;
      let onLanding = false;
      let activeFrame = '';
      const video = find('video');
      if (data.posterUrl) video.poster = data.posterUrl;
      if (data.videoUrl) video.src = data.videoUrl;
      const transport = find('.timeline');
      const stage = find('.stage');
      const angle = find('.camera-b').getContext('2d');
      const score = find('.summary strong');
      const confirmAll = find('.confirm-all');
      const angleReadouts = ['.knee-angle','.hip-angle','.rotation-angle'].map(find);
      const landingTab = find('.final-tab');
      landingTab.disabled = !completeExercise;
      const routineScore = find('#routine-score');
      const scoredSkills = find('#scored-skills');
      const routineExec = find('#routine-exec');
      const routineHd = find('#routine-hd');
      const routineTof = find('#routine-tof');
      const routineDd = find('#routine-dd');
      const routineDdStatus = find('#routine-dd-status');
      const saveRoutine = find('.save-routine');
      const saveStatus = find('.save-status');
      const followButtons = root.querySelectorAll('.follow-video');
      const skillStrip = find('.skills');
      let followVideo = false;
      const fmt = (value, places = 1) => (value / 10).toFixed(places);
      const lastFrame = frameTimes.length - 1;
      const routineEndLabel = 'End of skill ' + samples.length;
      // Use integer frame indices for native range controls (including iOS).
      transport.step = '1';
      transport.max = String(lastFrame);
      function paintTimeline(frame) {
        const index = Math.max(0, Math.min(lastFrame, frame));
        transport.value = String(index);
        transport.style.setProperty('--timeline-progress', (100 * index / Math.max(1,lastFrame)) + '%');
      }
      function frameAtPresentation(time) {
        let low = 0, high = frameTimes.length;
        while (low < high) {
          const middle = (low + high) >>> 1;
          if (frameTimes[middle] <= time + .000001) low = middle + 1;
          else high = middle;
        }
        return Math.max(0, low - 1);
      }
      function frameAt(time) {
        const before = frameAtPresentation(time);
        const after = Math.min(lastFrame, before + 1);
        return time - frameTimes[before] <= frameTimes[after] - time ? before : after;
      }
      function frameTime(frame) {
        const start = frameTimes[frame];
        return (start + (frameTimes[frame + 1] ?? duration)) / 2;
      }
      let displayFrame = -1;
      let pendingFrame = null;
      let issuedFrame = null;
      let dragging = false;
      let queuedScrub = null;
      let scrubRequest = 0;
      let onScreenSkill = -1;
      const splitStarts = samples.map(sample => sample[3]);
      const splitBounds = [0,...splitStarts,finalSplit,duration];

      function updateAngles(frame) {
        if (displayFrame === frame) return;
        displayFrame = frame;
        angleReadouts.forEach((output, index) => {
          const value = anglesByFrame[frame]?.[index];
          output.textContent = value == null ? '—' : value + '°';
        });
      }

      function node(tag, className, text) {
        const element = document.createElement(tag);
        if (className) element.className = className;
        if (text !== undefined) element.textContent = text;
        return element;
      }

      function appliedTotal(index) {
        return elementDeduction(id => amountFor(index,id));
      }

      function trackedCheck(index,id) {
        if (id === 'pike-down' && amountFor(index,'opening') === 3) return notApplicable;
        if (confirmations[index][id] === false || Object.hasOwn(edits[index],id)) return null;
        const check = applicabilityChecks[index]?.[id] ??
          (computerScoring && confirmations[index][id] !== true ? data.executionChecks?.[index]?.[id] : null);
        return needsExecutionReview(id,check) ? null : check;
      }

      function amountFor(index,id) {
        if (id === 'pike-down' && amountFor(index,'opening') === 3) return 0;
        return edits[index][id] ?? trackedCheck(index,id)?.amount ?? 0;
      }

      function rowConfirmation(index,id) {
        const confirmation = confirmations[index][id];
        const manual = confirmation === true;
        const automatic = confirmation === false || applicabilityChecks[index]?.[id]
          ? null : analysisChecks?.[index]?.[id];
        const tracked = trackedCheck(index,id);
        return {manual,automatic,tracked,checked: manual || Boolean(tracked || automatic)};
      }

      function executionScore(index) {
        const complete = executionRules.every(([id]) => rowConfirmation(index,id).checked);
        return complete ? (20 - 2 * appliedTotal(index)) / 10 : null;
      }

      const tiles = samples.map(([name], index) => {
        const tile = node('button', 'skill');
        tile.type = 'button';
        const {status} = ddCredit(index);
        const heading = node('span', 'skill-head');
        heading.append(node('span','muted',String(index+1).padStart(2,'0')),node('strong','',skillTitle(index)),node('span','',displayedDD(index)));
        const metrics = node('span', 'metrics');
        ['Exec','HD','TOF','Total'].forEach(label => {
          const metric = node('span', 'metric');
          metric.append(node('span','muted',label),node('span',label.toLowerCase(),'—'));
          metrics.append(metric);
        });
        const evidence = [notations[index]?.description ?? notationStatus(index), ddStatus[status]].filter(Boolean).join(' · ');
        tile.append(heading, node('span','skill-evidence',evidence), metrics);
        tile.setAttribute('aria-label','Open skill ' + (index+1) + ', ' + skillTitle(index) + ', ' + name + ', ' + notationStatus(index));
        bindSkillTile(tile,index);
        skillStrip.append(tile);
        return tile;
      });

      const splitButtons = splitBounds.slice(0,-1).map((start, index) => {
        const skillIndex = index - 1;
        const isSkill = skillIndex >= 0 && skillIndex < samples.length;
        const label = isSkill ? String(index).padStart(2,'0') : (index === 0 ? 'Lead-in' : 'After');
        const button = node('button',isSkill ? 'split' : 'split context',isSkill ? label : (index === 0 ? '·' : label));
        button.type = 'button';
        button.style.setProperty('--split-span',String(splitBounds[index+1]-start));
        button.setAttribute('aria-label','Jump to ' + (isSkill ? 'skill ' + index + ', ' + skillTitle(skillIndex) : label.toLowerCase()));
        button.addEventListener('click',() => seek(start));
        find('.split-rail').append(button);
        return button;
      });

      function showSplit(time, force = false) {
        const frame = frameAtPresentation(time);
        const splitIndex = splitBounds.findIndex((end, index) => index > 0 && frame < frameAt(end));
        const playbackIndex = splitIndex < 0 ? splitButtons.length-1 : splitIndex-1;
        if (!force && playbackIndex === onScreenSkill) return;
        onScreenSkill = playbackIndex;
        splitButtons.forEach((button,index) => {
          const current = index === playbackIndex;
          button.classList.toggle('on-screen',current);
          button.classList.toggle('card-open',!followVideo && !onLanding && index === selected+1);
          if (current) button.setAttribute('aria-current','true');
          else button.removeAttribute('aria-current');
        });
        tiles.forEach((button,index) => {
          const current = index+1 === playbackIndex;
          button.classList.toggle('on-screen',current);
          if (current) button.setAttribute('aria-current','true');
          else button.removeAttribute('aria-current');
        });
      }

      function skillScore(index) {
        const {value:difficulty, status} = ddCredit(index);
        if (['interruption','after_interruption','prohibited'].includes(status)) {
          return {difficulty, execution:null, hd:null, tof:null, tofEstimated:false, total:null};
        }
        const execution = executionScore(index);
        const hd = rowConfirmation(index,'hd').checked ? (10 - amountFor(index,'hd')) / 10 : null;
        const estimate = estimatedTof(index);
        const tof = timeOfFlight(index);
        const displayedTof = tof?.toFixed(3);
        const total = [difficulty, execution, hd, tof].every(value => value != null)
          ? (difficulty + execution + hd + Number(displayedTof)).toFixed(3)
          : null;
        return {difficulty, execution, hd, tof:displayedTof == null ? null : Number(displayedTof),
          tofEstimated:estimate != null && manualTof[index] == null, total};
      }

      function estimatedTof(index) {
        if (!computerScoring || confirmations[index].tof === false) return null;
        const value = samples[index][7];
        return validTof(value) ? value : null;
      }

      function validTof(value) {
        return Number.isFinite(value) && value > 0;
      }

      function timeOfFlight(index) {
        return manualTof[index] ?? estimatedTof(index);
      }

      function markTofEstimate(element, estimated) {
        element.classList.toggle('tof-estimate', estimated);
        element.title = estimated ? 'Computer estimate' : '';
      }

      function fillTofInput(input, index) {
        input.value = manualTof[index] ?? timeOfFlight(index)?.toFixed(3) ?? '';
        markTofEstimate(input, manualTof[index] == null && estimatedTof(index) != null);
      }

      function updateTotals() {
        followButtons.forEach(button => button.setAttribute('aria-pressed',String(followVideo)));
        let routineTotalThousandths = 0;
        let execHundredths = 0, hdTenths = 0, tofThousandths = 0, ddTenths = 0;
        let scoredSkillCount = 0;
        let scoredExecution = 0;
        let anyEstimatedTof = false;
        tiles.forEach((tile, index) => {
          const {difficulty, execution, hd, tof, tofEstimated, total} = skillScore(index);
          if (index < 10 && !routineDifficulty && difficulty != null) ddTenths += Math.round(difficulty * 10);
          if (index < 10 && execution != null) {
            execHundredths += Math.round(execution * 100);
            scoredExecution++;
          }
          hdTenths += Math.round((hd ?? 0) * 10);
          tofThousandths += Math.round((tof ?? 0) * 1000);
          anyEstimatedTof ||= tofEstimated;
          if (index < 10 && total != null) {
            routineTotalThousandths += Math.round(Number(total) * 1000);
            scoredSkillCount++;
          }
          tile.querySelector('.exec').textContent = execution?.toFixed(2) ?? '—';
          tile.querySelector('.hd').textContent = hd?.toFixed(1) ?? '—';
          const tofCell = tile.querySelector('.tof');
          tofCell.textContent = tof?.toFixed(3) ?? '—';
          markTofEstimate(tofCell, tofEstimated);
          tile.querySelector('.total').textContent = total ?? '—';
          tile.setAttribute('aria-pressed', String(!followVideo && !onLanding && selected === index));
        });
        const countingSkills = routineDifficulty?.elements.filter(element =>
          !['interruption','after_interruption','prohibited'].includes(element.status)).length ?? samples.length;
        const ready = scoredSkillCount === countingSkills && (!routineDifficulty || routineDifficulty.value != null);
        const landingAdjustment = landingScoreAdjustment(landingChoices, completeExercise, scoredExecution === 10);
        execHundredths -= landingAdjustment * 10;
        if (scoredSkillCount === 10) routineTotalThousandths -= landingAdjustment * 100;
        const totalScore = ready ? ((routineTotalThousandths + Math.round((routineDifficulty?.bonus ?? 0) * 1000)) / 1000).toFixed(3) : '—';
        if (routineScore.value !== totalScore) routineScore.value = totalScore;
        const skillCount = String(scoredSkillCount);
        if (scoredSkills.value !== skillCount) scoredSkills.value = skillCount;
        for (const [output, value] of [
          [routineExec, (execHundredths / 100).toFixed(2)],
          [routineHd, (hdTenths / 10).toFixed(1)],
          [routineTof, (tofThousandths / 1000).toFixed(3)],
          [routineDd, routineDifficulty ? difficultyText(routineDifficulty.value) : (ddTenths / 10).toFixed(1)],
        ]) {
          if (output.value !== value) output.value = value;
        }
        markTofEstimate(routineTof, anyEstimatedTof);
        if (routineDdStatus && routineDifficulty) {
          const {disqualified, nominationsMissing, incomplete, subtotal, bonus, interruptedAt} = routineDifficulty;
          const status = disqualified ? 'Disqualified · prohibited rotation'
            : nominationsMissing ? 'Enter two AG3 first exercise DD flights'
            : incomplete ? 'DD needs review · resolved subtotal ' + subtotal.toFixed(1)
            : bonus ? 'Exercise bonus +' + bonus.toFixed(1) : '';
          routineDdStatus.textContent = [status, interruptedAt != null ? 'Interruption at flight ' + interruptedAt : ''].filter(Boolean).join(' · ');
        }
        landingTab.setAttribute('aria-pressed', String(onLanding));
        const landing = landingDeduction(landingChoices);
        landingTab.textContent = 'Final landing · ' + (!completeExercise ? 'Requires 10 valid skills' : landing == null ? 'Review' : fmt(landing, 2));
        score.textContent = onLanding ? (landing == null ? '—' : fmt(landing, 2)) : fmt(appliedTotal(selected), 2);
        showSplit(frameTimes[Math.max(0,displayFrame)],true);
      }

      function renderDeductions() {
        const groups = onLanding ? landingRules : skillGroups;
        find('.deduction-heading').textContent = onLanding ? 'Final landing deduction' : 'Execution deductions';
        find('.summary-total span').textContent = onLanding ? 'Greatest final-landing deduction' : `Applied deduction · max ${fmt(elementCap)}`;
        const panels = groups.map(([title,cap,groupRules]) => {
          const rules = onLanding && landingChoices.instability != null ? [...groupRules,legacyInstability] : groupRules;
          const group = node('fieldset',rules.includes(hdRule) ? 'group hd-group' : 'group');
          const legend = node('legend');
          const label = Number.isFinite(cap) ? `${title} · max ${fmt(cap)}` : title;
          if (onLanding || rules.includes(hdRule)) {
            legend.textContent = label;
          } else {
            const button = node('button','confirm-group',label);
            button.type = 'button';
            button.title = 'Toggle confirmation for ' + title.toLowerCase();
            button.addEventListener('click',() => toggleConfirmations(group));
            legend.append(button);
          }
          group.append(legend);
          rules.forEach(([id,label,amounts]) => {
            const row = node('div','fault');
            if (onLanding) row.append(node('span','fault-label',label));
            else {
              const review = node('label','fault-review');
              const checkbox = node('input','fault-review-check');
              checkbox.type = 'checkbox';
              checkbox.dataset.fault = id;
              checkbox.setAttribute('aria-label','Confirm review of ' + label);
              const source = node('small','fault-review-source');
              source.id = 'review-source-' + id;
              checkbox.setAttribute('aria-describedby',source.id);
              const copy = node('span','fault-review-copy');
              copy.append(node('span','fault-label',label),source);
              review.append(checkbox,copy);
              review.addEventListener('change',() => {
                setConfirmation(id,checkbox.checked);
                saveDeductions();
              });
              row.append(review);
              const check = computerScoring ? data.executionChecks?.[selected]?.[id] : null;
              if (airborneDeductions.has(id) && Number.isFinite(check?.stamp)) {
                const evidence = node('button','fault-evidence','Evidence');
                evidence.type = 'button';
                evidence.title = check.reason ?? label;
                evidence.setAttribute('aria-label','Jump to evidence for ' + label);
                evidence.addEventListener('click',() => {
                  seek(check.stamp);
                  if (matchMedia('(max-width: 767px)').matches) find('.video-box').scrollIntoView({block:'start'});
                });
                row.append(evidence);
              }
            }
            const choices = node('div','choice');
            amounts.forEach(amount => {
              const button = node('button','amount',amount ? '−' + fmt(amount) : '0.00');
              button.type = 'button';
              button.dataset.fault = id;
              button.dataset.amount = amount;
              button.setAttribute('aria-label',label + ', ' + fmt(amount) + ' points');
              button.addEventListener('click', () => {
                if (onLanding) {
                  const wasSelected = landingChoices[id] === amount;
                  const hadLegacyInstability = landingChoices.instability != null;
                  if (id === 'clean') landingChoices = wasSelected ? {} : {clean:0};
                  else {
                    delete landingChoices.clean;
                    if (id === 'out-bounce' || id === 'on-bed') delete landingChoices.instability;
                    if (wasSelected) delete landingChoices[id];
                    else landingChoices[id] = amount;
                  }
                  if (hadLegacyInstability && landingChoices.instability == null) renderDeductions();
                } else {
                  if (confirmations[selected][id] || button.disabled) return;
                  if (edits[selected][id] === amount) edits[selected][id] = 0;
                  else edits[selected][id] = amount;
                }
                saveDeductions();
              });
              choices.append(button);
            });
            row.append(choices);
            group.append(row);
          });
          return group;
        });
        if (!onLanding) panels.push(renderTimeOfFlight(selected));
        find('.deductions').replaceChildren(...panels);
        updatePressedAmounts();
        updateConfirmations();
      }

      function renderTimeOfFlight(index) {
        const group = node('fieldset','group tof-group');
        const row = node('div','fault');
        const checkbox = node('input','fault-review-check');
        checkbox.type = 'checkbox';
        checkbox.dataset.fault = 'tof';
        checkbox.setAttribute('aria-label','Confirm time of flight');
        checkbox.addEventListener('change',() => {
          setConfirmation('tof',checkbox.checked);
          saveDeductions();
        });

        const input = node('input','tof-input');
        input.type = 'text';
        input.inputMode = 'decimal';
        input.enterKeyHint = 'done';
        input.setAttribute('aria-label','Time of flight in seconds');
        fillTofInput(input, index);
        input.addEventListener('focus',() => video.pause());
        input.addEventListener('blur',() => fillTofInput(input, index));
        input.addEventListener('input',() => {
          const value = input.value.trim();
          const seconds = Number(value.replace(',','.'));
          manualTof[index] = /^(?:\d+(?:[.,]\d*)?|[.,]\d+)$/.test(value) && validTof(seconds) ? seconds : null;
          delete confirmations[index].tof;
          markTofEstimate(input, false);
          saveDeductions();
        });
        input.addEventListener('keydown',event => {
          if (event.key !== 'Enter' || event.isComposing) return;
          event.preventDefault();
          setConfirmation('tof',true);
          saveDeductions();
        });
        const value = node('label','tof-value');
        value.append(input,node('span','fault-label','s'));
        row.append(checkbox,value);
        group.append(node('legend','','Time of flight (TOF)'),row);
        return group;
      }

      function updateConfirmations() {
        const checkboxes = [...root.querySelectorAll('.fault-review-check')];
        checkboxes.forEach(checkbox => {
          const id = checkbox.dataset.fault;
          if (id === 'tof') {
            const confirmation = confirmations[selected].tof;
            const estimate = estimatedTof(selected);
            checkbox.checked = confirmation ?? (manualTof[selected] != null || estimate != null);
            checkbox.dataset.source = confirmation == null && manualTof[selected] == null && estimate != null
              ? 'analysis' : '';
            return;
          }
          const {manual,automatic,tracked,checked} = rowConfirmation(selected,id);
          const row = checkbox.closest('.fault');
          const source = row.querySelector('.fault-review-source');
          const dimmed = !manual && tracked?.notApplicable === true;
          const check = computerScoring ? data.executionChecks?.[selected]?.[id] : null;
          const needsReview = !manual && !tracked && !Object.hasOwn(edits[selected],id) && needsExecutionReview(id,check);
          const trackerSource = tracked?.confidence && tracked.source !== 'video_review' && airborneDeductions.has(id)
            ? 'low' : tracked?.confidence;
          checkbox.checked = checked;
          checkbox.dataset.source = manual ? '' : (trackerSource ?? (tracked || automatic ? 'analysis' : ''));
          row.classList.toggle('not-applicable',dimmed);
          if (dimmed) checkbox.setAttribute('aria-description','Not applicable');
          else if (!manual && tracked?.confidence === 'low') checkbox.setAttribute('aria-description','Low-confidence tracker estimate');
          else if (!manual && tracked?.confidence === 'higher') checkbox.setAttribute('aria-description',
            tracked.source === 'video_review' ? 'Reviewed from video' : 'Tracker estimate');
          else checkbox.removeAttribute('aria-description');
          source.textContent = needsReview
            ? check.reason ?? 'Needs review'
            : !manual && tracked?.source === 'video_review' ? 'Reviewed from video'
            : !manual && tracked && !dimmed ? 'Computer estimate'
            : manual || tracked ? '' : (automatic ?? '');
          source.hidden = source.textContent === '';
          const evidence = row.querySelector('.fault-evidence');
          if (evidence) evidence.hidden = dimmed;
          row.querySelectorAll('.amount').forEach(button => { button.disabled = manual || Boolean(tracked); });
        });
        root.querySelectorAll('.confirm-group').forEach(button => {
          const pending = button.closest('.group').querySelector('.fault-review-check:not(:checked)');
          button.setAttribute('aria-pressed',String(!pending));
        });
        confirmAll.hidden = onLanding;
        confirmAll.setAttribute('aria-pressed',String(!onLanding && checkboxes.every(checkbox => checkbox.checked)));
      }

      function setConfirmation(id,checked) {
        if (id === 'tof') {
          confirmations[selected].tof = checked;
          fillTofInput(find('.tof-input'), selected);
          return;
        }
        const tracked = trackedCheck(selected,id);
        if (!checked && tracked) {
          // Keep the tracker amount selected when its confirmation is cleared.
          edits[selected][id] = amountFor(selected,id);
        }
        confirmations[selected][id] = checked;
      }

      function toggleConfirmations(scope) {
        const checkboxes = [...scope.querySelectorAll('.fault-review-check')];
        const checked = checkboxes.some(checkbox => !checkbox.checked);
        checkboxes.forEach(checkbox => {
          if (checkbox.checked !== checked) setConfirmation(checkbox.dataset.fault,checked);
        });
        saveDeductions();
      }

      confirmAll.addEventListener('click',() => {
        if (!onLanding) toggleConfirmations(root);
      });

      function saveDeductions() {
        updatePressedAmounts();
        updateConfirmations();
        updateTotals();
        persist();
        saveRoutine.textContent = 'Save';
        saveStatus.textContent = '';
      }

      function updatePressedAmounts() {
        root.querySelectorAll('.amount').forEach(button => {
          const {fault, amount} = button.dataset;
          const active = onLanding ? landingChoices[fault] === +amount : amountFor(selected,fault) === +amount;
          button.setAttribute('aria-pressed', String(active));
        });
      }

      function judgingDraft() {
        return {edits,confirmations,landingChoices,manualTof,executionReviewRevision};
      }

      function writeScorecard(changes) {
        demo.update(state => {
          if (state.attempt !== attempt) {
            location.reload();
            throw new Error('Demo was reset');
          }
          return {...state, ...changes};
        });
      }

      function persist() {
        try { writeScorecard({draft: judgingDraft()}); }
        catch { /* Browser settings can disable local storage. */ }
      }

      saveRoutine.addEventListener('click',() => {
        const skills = samples.map((_,index) => {
          const scores = skillScore(index);
          return {skill:index+1, notation:skillTitle(index), ...scores,
            executionDeduction:appliedTotal(index)/10, hdDeduction:amountFor(index,'hd')/10};
        });
        try {
          const draft = judgingDraft();
          writeScorecard({draft, saved: {
            ...draft, skills, routineTotal:routineScore.value === '—' ? null : Number(routineScore.value),
            routineDifficulty: routineDifficulty?.value ?? null,
            scoredSkills:Number(scoredSkills.value), savedAt:new Date().toISOString()
          }});
          saveRoutine.textContent = 'Saved';
          saveStatus.textContent = 'Scorecard saved in this browser.';
        } catch {
          saveRoutine.textContent = 'Retry';
          saveStatus.textContent = 'Could not save routine scores on this device.';
        }
      });

      function restore(saved, count = samples.length) {
        if (!saved || !Array.isArray(saved.edits) || saved.edits.length !== count) return false;
        saved.edits.forEach((_, index) => {
          const review = restoreSkillDeductions(saved, index, executionReviewRevision);
          edits[index] = review.edits;
          confirmations[index] = review.confirmations;
          const tof = saved.manualTof?.[index];
          manualTof[index] = validTof(tof) ? tof : null;
        });
        landingChoices = count === samples.length ? restoreLandingChoices(saved) : {};
        return true;
      }

      function seek(time, label = '') {
        discardQueuedScrub();
        seekFrame(frameAt(time),label);
      }

      function seekFrame(frame, label = '') {
        activeFrame = label;
        video.pause();
        pendingFrame = frame;
        updateScrubber(frame);
        updateFrameButtons();
        requestPendingFrame();
      }

      function requestPendingFrame() {
        if (pendingFrame === null || video.readyState < 1 || video.seeking) return;
        const time = frameTime(pendingFrame);
        issuedFrame = pendingFrame;
        if (Math.abs(video.currentTime-time) < .000001) {
          syncFrame();
          return;
        }
        video.currentTime = time;
      }

      function updateFrameButtons() {
        root.querySelectorAll('.frame').forEach(button =>
          button.setAttribute('aria-pressed', String(button.dataset.label === activeFrame)));
      }

      function showFrames() {
        const [, , , start, shape, , , , opening, openingConfirmed] = samples[selected];
        const lastContact = samples.at(-1)[5] ?? finalSplit;
        const phases = data.phaseFrames?.[selected];
        const useTwistFinish = Boolean(analysisChecks?.[selected]?.opening);
        const frames = onLanding
          ? [[routineEndLabel,lastContact], ['End of clip',frameTimes.at(-1)]]
          : [
              ['Takeoff',data.keyImages?.[selected]?.Takeoff ? samples[selected][6] ?? start : start],
              ['Held shape', shape],
              useTwistFinish ? ['Twist finish',phases?.twistFinish] : ['Opening',opening,!openingConfirmed],
              ['Final 3 o’clock',phases?.threeOClock,phases?.threeOClockNeedsReview]
            ];
        function jumpToKeyFrame(stamp,label) {
          seek(stamp,label);
          if (matchMedia('(max-width: 767px)').matches) find('.video-box').scrollIntoView({block:'start'});
        }
        const buttons = frames.map(([label, stamp, uncertain]) => {
          const button = node('button','frame');
          button.type = 'button';
          button.dataset.label = label;
          button.disabled = stamp == null;
          const needsReview = stamp == null || uncertain;
          const actionLabel = stamp == null ? label + ' unavailable' : 'Jump to ' + label.toLowerCase();
          button.setAttribute('aria-label',actionLabel + (needsReview ? '. Needs review' : ''));
          if (stamp != null) {
            const image = node('img');
            image.src = (!onLanding && data.keyImages?.[selected]?.[label])
              || (data.frameBase ?? './frames/') + frameAt(stamp) + '.jpg';
            if (data.frameBase) image.classList.add('native-frame');
            image.alt = '';
            image.width = 360;
            image.height = 180;
            button.append(image);
            button.addEventListener('click',() => jumpToKeyFrame(stamp,label));
          } else {
            const placeholder = node('div','frame-placeholder','—');
            placeholder.setAttribute('aria-hidden','true');
            button.append(placeholder);
          }
          const estimatedThree = label === 'Final 3 o’clock' && phases?.threeOClockEstimated;
          if (estimatedThree) button.title = 'Estimated from the torso angle';
          button.append(node('span','',estimatedThree ? '~ ' + label : label));
          return button;
        });
        find('.frame-list').replaceChildren(...buttons);
        updateFrameButtons();
      }

      function openSkillCard(index) {
        onLanding = false;
        selected = index;
        const {status} = ddCredit(index);
        find('.detail-meta').textContent = [
          `Skill ${index + 1} of ${samples.length}`,
          displayedDD(index),
          notations[index]?.description,
          ddStatus[status],
          notationStatus(index, {compact:true}),
        ].filter(Boolean).join(' · ');
        find('.detail-title').textContent = skillTitle(index);
        activeFrame = '';
        showFrames();
        renderDeductions();
        updateTotals();
      }

      function selectSkill(index) {
        openSkillCard(index);
        seek(splitStarts[index],'Takeoff');
      }

      function followCurrentSkill() {
        const index = onScreenSkill-1;
        if (followVideo && index >= 0 && index < samples.length && (index !== selected || onLanding)) openSkillCard(index);
      }

      followButtons.forEach(button => button.addEventListener('click', () => {
        followVideo = !followVideo;
        followCurrentSkill();
        updateTotals();
      }));

      function bindSkillTile(tile,index) {
        let gesture = null;
        let suppressClick = false;
        tile.addEventListener('pointerdown',event => {
          if (!event.isPrimary || event.button !== 0 || gesture) return;
          suppressClick = false;
          const state = {
            pointer:event.pointerId, x:event.clientX, startX:event.clientX, startY:event.clientY,
            scroll:skillStrip.scrollLeft, mode:'waiting'
          };
          gesture = state;
          tile.setPointerCapture(event.pointerId);
          state.timer = setTimeout(() => {
            if (gesture !== state || state.mode !== 'waiting') return;
            state.mode = 'scrub';
            state.first = frameAt(splitStarts[index]);
            state.last = frameAt(splitBounds[index+2])-1;
            state.origin = displayFrame >= state.first && displayFrame <= state.last ? displayFrame : state.first;
            state.anchor = state.x;
            state.scale = (state.last-state.first) / tile.clientWidth;
            openSkillCard(index);
            discardQueuedScrub();
            seekFrame(state.origin);
          },300);
        });
        tile.addEventListener('pointermove',event => {
          const state = gesture;
          if (state?.pointer !== event.pointerId) return;
          state.x = event.clientX;
          const dx = state.x-state.startX;
          if (state.mode === 'waiting' && Math.abs(dx) > 8 && Math.abs(dx) > Math.abs(event.clientY-state.startY)) {
            clearTimeout(state.timer);
            state.mode = 'scroll';
            skillStrip.classList.add('dragging-strip');
          }
          if (state.mode === 'scroll') skillStrip.scrollLeft = state.scroll-dx;
          if (state.mode === 'scrub') {
            const frame = Math.max(state.first,Math.min(state.last,Math.round(state.origin+(state.x-state.anchor)*state.scale)));
            if (frame !== (pendingFrame ?? displayFrame)) seekFrame(frame);
          }
        });
        tile.addEventListener('touchmove',event => {
          if (gesture?.mode === 'scrub' && event.cancelable) event.preventDefault();
        },{passive:false});
        const finish = event => {
          if (gesture?.pointer !== event.pointerId) return;
          clearTimeout(gesture.timer);
          suppressClick = gesture.mode !== 'waiting' || event.type !== 'pointerup';
          gesture = null;
          skillStrip.classList.remove('dragging-strip');
        };
        for (const type of ['pointerup','pointercancel','lostpointercapture']) tile.addEventListener(type,finish);
        tile.addEventListener('contextmenu',event => event.preventDefault());
        tile.addEventListener('click',event => {
          if (!suppressClick || (!event.detail && !event.pointerType)) selectSkill(index);
        });
      }

      landingTab.addEventListener('click', () => {
        if (!completeExercise) return;
        followVideo = false;
        onLanding = true;
        find('.detail-meta').textContent = 'After skill ' + samples.length;
        find('.detail-title').textContent = 'Final landing';
        activeFrame = routineEndLabel;
        showFrames();
        renderDeductions();
        seek(samples.at(-1)[5] ?? finalSplit,routineEndLabel);
        updateTotals();
      });

      function drawCamera(time) {
        angle.fillStyle = '#162639';
        angle.fillRect(0,0,640,320);
        angle.save();
        angle.translate(321,213);
        angle.transform(1,.31,-.68,.58,0,0);
        angle.fillStyle = '#2c4561';
        angle.fillRect(-155,-84,310,168);
        angle.fillStyle = '#526d87';
        angle.fillRect(-135,-64,270,128);
        angle.strokeStyle = '#a8c5db';
        angle.lineWidth = 2;
        angle.strokeRect(-131,-60,262,120);
        angle.strokeStyle = '#9ab2c9';
        angle.strokeRect(-69,-35,138,70);
        angle.beginPath();
        angle.moveTo(-12,0);
        angle.lineTo(12,0);
        angle.moveTo(0,-12);
        angle.lineTo(0,12);
        angle.stroke();
        angle.restore();
        const flight = samples.find(([, , , start, , end],index) => time >= start && time <= (end ?? samples[index+1]?.[3] ?? start));
        const phase = flight ? Math.max(0,Math.min(1,(time-flight[3]) / ((flight[5] ?? flight[3]+1.5)-flight[3]))) : 0;
        const height = Math.sin(Math.PI*phase);
        const x = 320 + (phase-.5)*36;
        const feetY = 212 - 102*height;
        angle.fillStyle = '#0c1927';
        angle.beginPath();
        angle.ellipse(x+20,211,15,6,.18,0,Math.PI*2);
        angle.fill();
        const points = [[0,-40,0,-17],[0,-36,-10,-47],[0,-36,11,-48],[0,-17,-6,0],[0,-17,6,0]];
        angle.save();
        angle.translate(x,feetY);
        if (height > .15) angle.rotate(phase*Math.PI*2);
        angle.strokeStyle = '#c2e2ff';
        angle.lineWidth = 4;
        angle.lineCap = 'round';
        for (const [x1,y1,x2,y2] of points) {
          angle.beginPath();
          angle.moveTo(x1,y1);
          angle.lineTo(x2,y2);
          angle.stroke();
        }
        angle.fillStyle = '#c2e2ff';
        angle.beginPath();
        angle.arc(0,-48,5,0,Math.PI*2);
        angle.fill();
        angle.restore();
        angle.fillStyle = '#c9d9ec';
        angle.font = '14px system-ui';
        angle.fillText('Simulated placement · 45° across / 45° down',16,24);
      }

      function updateScrubber(frame) {
        if (!dragging && video.paused) paintTimeline(frame);
        transport.setAttribute('aria-valuetext',frameTimes[frame].toFixed(3) + ' seconds');
      }

      function showFrame(frame) {
        const time = frameTimes[frame];
        updateScrubber(frame);
        if (frame === displayFrame) return;
        updateAngles(frame);
        find('.time').textContent = time.toFixed(3) + ' / ' + duration.toFixed(2) + ' s';
        find('.split-rail').style.setProperty('--playhead',String(time/frameTimes[lastFrame]));
        showSplit(time);
        followCurrentSkill();
        drawCamera(time);
      }

      const play = find('.play');
      play.addEventListener('dblclick',event => event.preventDefault());
      play.addEventListener('click', () => {
        if (video.paused) {
          dragging = false;
          scrubPointer = null;
          video.play().then(startPlaybackSlider).catch(updatePlay);
        }
        else video.pause();
        updatePlay();
      });
      const speed = find('.playback-speed');
      const playbackRates = [1,.5,.2,.1];
      speed.addEventListener('click',() => {
        const index = playbackRates.indexOf(video.playbackRate);
        const rate = playbackRates[(index+1) % playbackRates.length];
        video.playbackRate = rate;
        speed.textContent = rate + '×';
        speed.setAttribute('aria-label','Playback speed: ' + rate + '×');
        speed.dataset.slow = String(rate !== 1);
      });
      function updatePlay() {
        play.textContent = video.paused ? '▶' : 'Ⅱ';
        play.setAttribute('aria-label',video.paused ? 'Play video' : 'Pause video');
      }
      // Keep the native range thumb tied to the video clock, independently
      // of decoded-frame callbacks and frame-specific judging updates.
      let playbackSliderRequest = 0;
      let playbackSliderTimer = 0;
      function trackPlaybackSlider() {
        if (video.paused || video.ended) {
          playbackSliderRequest = 0;
          return;
        }
        paintTimeline(frameAtPresentation(video.currentTime));
        playbackSliderRequest = requestAnimationFrame(trackPlaybackSlider);
      }
      function startPlaybackSlider() {
        if (playbackSliderRequest) cancelAnimationFrame(playbackSliderRequest);
        clearInterval(playbackSliderTimer);
        playbackSliderTimer = setInterval(() => {
          if (!video.paused && !dragging) paintTimeline(frameAtPresentation(video.currentTime));
        }, 50);
        trackPlaybackSlider();
      }
      function stopPlaybackSlider() {
        cancelAnimationFrame(playbackSliderRequest);
        clearInterval(playbackSliderTimer);
        playbackSliderTimer = 0;
        playbackSliderRequest = 0;
      }
      video.addEventListener('playing',startPlaybackSlider);
      video.addEventListener('play',() => {
        // Native iOS range controls can finish without a pointerup event.
        dragging = false;
        discardQueuedScrub();
        startPlaybackSlider();
        updatePlay();
      });
      video.addEventListener('pause',() => {
        stopPlaybackSlider();
        if (!dragging && pendingFrame === null) updateScrubber(frameAtPresentation(video.currentTime));
        updatePlay();
      });
      function syncFrame() {
        if (video.readyState < 2 || video.seeking) return;
        const frame = frameAtPresentation(video.currentTime);
        if (pendingFrame !== null && pendingFrame !== issuedFrame && frame !== pendingFrame) {
          requestPendingFrame();
          return;
        }
        pendingFrame = null;
        issuedFrame = null;
        showFrame(frame);
      }
      video.addEventListener('loadedmetadata',requestPendingFrame);
      video.addEventListener('loadeddata',syncFrame);
      video.addEventListener('seeked',syncFrame);
      const hasFrameCallback = typeof video.requestVideoFrameCallback === 'function';
      let lastPresentation = -Infinity;
      video.addEventListener('timeupdate',() => {
        // Safari may expose frame callbacks without delivering them reliably.
        if (!hasFrameCallback || (video.paused && pendingFrame !== null) ||
            (!video.paused && performance.now() - lastPresentation > 250)) syncFrame();
        if (!video.paused && !video.seeking && !dragging) {
          paintTimeline(frameAtPresentation(video.currentTime));
        }
      });
      if (hasFrameCallback) {
        const present = (_now, {mediaTime}) => {
          lastPresentation = performance.now();
          const frame = frameAtPresentation(mediaTime);
          const currentPresentation = pendingFrame === null ? frame >= displayFrame : frame === pendingFrame;
          if (!video.seeking && currentPresentation) {
            pendingFrame = null;
            issuedFrame = null;
            showFrame(frame);
          }
          video.requestVideoFrameCallback(present);
        };
        video.requestVideoFrameCallback(present);
      }
      video.addEventListener('ended',() => {
        stopPlaybackSlider();
        paintTimeline(lastFrame);
        if (pendingFrame !== null && pendingFrame !== lastFrame) {
          requestPendingFrame();
          return;
        }
        pendingFrame = null;
        issuedFrame = null;
        showFrame(lastFrame);
      });

      function discardQueuedScrub() {
        if (scrubRequest) cancelAnimationFrame(scrubRequest);
        scrubRequest = 0;
        queuedScrub = null;
      }

      function flushScrub() {
        const frame = queuedScrub;
        discardQueuedScrub();
        if (frame !== null) seekFrame(frame);
      }

      function commitScrub() {
        // Some touch controls report only a final change, without an input event.
        const frame = Math.max(0, Math.min(lastFrame, Math.round(Number(transport.value))));
        discardQueuedScrub();
        if (frame !== (pendingFrame ?? displayFrame)) seekFrame(frame);
        else updateScrubber(frame);
      }

      // Own touch scrubbing rather than relying on WebKit's native range gestures.
      let scrubPointer = null;
      function scrubAt(clientX) {
        const rect = transport.getBoundingClientRect();
        const ratio = Math.max(0, Math.min(1, (clientX - rect.left - 10) / Math.max(1, rect.width - 20)));
        const frame = Math.round(ratio * lastFrame);
        paintTimeline(frame);
        queuedScrub = frame;
        if (!scrubRequest) scrubRequest = requestAnimationFrame(flushScrub);
      }
      transport.addEventListener('pointerdown', event => {
        if (scrubPointer !== null || event.button !== 0) return;
        event.preventDefault();
        scrubPointer = event.pointerId;
        dragging = true;
        video.pause();
        try { transport.setPointerCapture(event.pointerId); } catch {}
        scrubAt(event.clientX);
      });
      transport.addEventListener('pointermove', event => {
        if (event.pointerId !== scrubPointer) return;
        event.preventDefault();
        scrubAt(event.clientX);
      });
      function finishDrag(event) {
        if (scrubPointer === null || (event.pointerId != null && event.pointerId !== scrubPointer)) return;
        if (event.type === 'pointerup') scrubAt(event.clientX);
        scrubPointer = null;
        dragging = false;
        commitScrub();
      }
      window.addEventListener('pointerup',finishDrag);
      window.addEventListener('pointercancel',finishDrag);
      transport.addEventListener('lostpointercapture',finishDrag);
      window.addEventListener('blur',finishDrag);
      transport.addEventListener('input', () => {
        if (dragging) return;
        video.pause();
        commitScrub();
      });
      transport.addEventListener('change', () => {
        if (!dragging) commitScrub();
      });
      const step = delta => {
        const current = queuedScrub ?? pendingFrame ?? frameAtPresentation(video.currentTime);
        discardQueuedScrub();
        seekFrame(Math.min(lastFrame,Math.max(0,current+delta)));
      };
      transport.addEventListener('keydown',event => {
        const delta = {ArrowLeft:-1,ArrowDown:-1,ArrowRight:1,ArrowUp:1,Home:-lastFrame,End:lastFrame}[event.key];
        if (typeof delta !== 'number') return;
        event.preventDefault();
        step(delta);
      });
      document.addEventListener('keydown',event => {
        if (onLanding || event.defaultPrevented || event.ctrlKey || event.metaKey || event.altKey ||
            event.isComposing || !/^[0-9.,]$/.test(event.key)) return;
        if (document.activeElement?.closest('input:not([type="range"]):not([type="checkbox"]), textarea, select, [contenteditable]')) return;
        const input = find('.tof-input');
        event.preventDefault();
        input.focus({preventScroll:true});
        input.value = event.key;
        input.dispatchEvent(new Event('input'));
      });
      function bindFrameButton(button, direction) {
        let pointer = null;
        let holdDelay = 0;
        let holdFrame = 0;
        let held = false;
        let suppressClick = false;

        function stopHold() {
          clearTimeout(holdDelay);
          cancelAnimationFrame(holdFrame);
          pointer = null;
          button.classList.remove('holding');
          suppressClick = held;
          held = false;
        }

        button.addEventListener('pointerdown', event => {
          if (!event.isPrimary || event.button !== 0 || pointer !== null) return;
          pointer = event.pointerId;
          suppressClick = false;
          button.setPointerCapture(pointer);
          holdDelay = setTimeout(() => {
            if (pointer === null) return;
            held = true;
            button.classList.add('holding');
            const startFrame = queuedScrub ?? pendingFrame ?? frameAtPresentation(video.currentTime);
            discardQueuedScrub();
            video.pause();
            const started = performance.now();
            const update = now => {
              const time = frameTimes[startFrame] + direction * (now-started) * .0002;
              const frame = frameAt(time);
              if (frame !== (pendingFrame ?? displayFrame)) seekFrame(frame);
              if (frame !== (direction < 0 ? 0 : lastFrame)) holdFrame = requestAnimationFrame(update);
            };
            holdFrame = requestAnimationFrame(update);
          },240);
        });
        for (const type of ['pointerup','pointercancel','lostpointercapture']) {
          button.addEventListener(type,event => {
            if (event.pointerId === pointer) stopHold();
          });
        }
        window.addEventListener('blur',() => {
          if (pointer !== null) stopHold();
        });
        button.addEventListener('contextmenu',event => event.preventDefault());
        button.addEventListener('click',event => {
          if (suppressClick && (event.detail || event.pointerType)) {
            suppressClick = false;
            return;
          }
          step(direction);
        });
      }
      bindFrameButton(find('.previous'),-1);
      bindFrameButton(find('.next'),1);
      const swap = find('.swap');
      const cameraButtons = [...root.querySelectorAll('.camera-mode button')];
      function setSwapped(swapped) {
        stage.classList.toggle('swapped',swapped);
        find('.main-camera').textContent = swapped ? 'Camera B · Simulated' : 'Camera A · Side';
        swap.firstElementChild.textContent = swapped ? 'Swap to A · Side ↗' : 'Swap to B · Simulated ↗';
      }
      swap.addEventListener('click',() => setSwapped(!stage.classList.contains('swapped')));
      cameraButtons.forEach(button => button.addEventListener('click',() => {
        const single = button.dataset.cameraCount === '1';
        if (single) setSwapped(false);
        find('.camera-b').hidden = single;
        swap.hidden = single;
        cameraButtons.forEach(option => option.setAttribute('aria-pressed',String(option === button)));
      }));

      if (!restore(demoState.draft)) restore(demoState.saved);
      if (demoState.saved) {
        saveStatus.textContent = 'This browser has a saved scorecard.';
      }
      selectSkill(selected);

      function refreshDemoControls() {
        let current;
        try { current = demo.read(); }
        catch { return; }
        if (current.attempt !== attempt) {
          location.reload();
          return;
        }
        const enabled = current.computerScoring === true;
        if (enabled === computerScoring) return;
        computerScoring = enabled;
        updateMode();
        renderDeductions();
        updateTotals();
      }

      window.addEventListener('pageshow', refreshDemoControls);
      window.addEventListener('storage', event => {
        if (event.key === demo.key || event.key === null) refreshDemoControls();
      });
    })();
