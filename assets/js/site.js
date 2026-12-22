(function () {
  document.documentElement.classList.add('has-js');

  var prefersReduced =
    typeof window.matchMedia === 'function' &&
    window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  var STORAGE_ESTIMATE_KEY = 'veresk_visit_estimate_v1';
  var STORAGE_DRAFT_KEY = 'veresk_appointment_draft_v1';

  var lenisInstance = null;

  function formatRub(amount) {
    return (
      Math.round(amount)
        .toString()
        .replace(/\B(?=(\d{3})+(?!\d))/g, '\u00a0') + '\u00a0₽'
    );
  }

  function safeReadStorage(key, fallback) {
    try {
      var raw = window.localStorage.getItem(key);
      if (!raw) return fallback;
      var parsed = JSON.parse(raw);
      return parsed !== null && parsed !== undefined ? parsed : fallback;
    } catch (err) {
      return fallback;
    }
  }

  function safeWriteStorage(key, value) {
    try {
      window.localStorage.setItem(key, JSON.stringify(value));
    } catch (err) {
      return;
    }
  }

  function initLenis() {
    if (prefersReduced || typeof window.Lenis !== 'function') return null;
    try {
      var lenis = new window.Lenis({
        duration: 1.05,
        easing: function (t) {
          return Math.min(1, 1.001 - Math.pow(2, -10 * t));
        },
        smoothWheel: true
      });
      function raf(time) {
        lenis.raf(time);
        window.requestAnimationFrame(raf);
      }
      window.requestAnimationFrame(raf);
      return lenis;
    } catch (err) {
      return null;
    }
  }

  function initHeader() {
    var bar = document.querySelector('.clinic-bar');
    var toggle = document.querySelector('.clinic-bar__toggle');
    var nav = document.querySelector('.clinic-bar__nav');

    if (bar) {
      var onScroll = function () {
        bar.classList.toggle('clinic-bar--scrolled', window.scrollY > 14);
      };
      window.addEventListener('scroll', onScroll, { passive: true });
      onScroll();
    }

    if (toggle && nav) {
      toggle.addEventListener('click', function () {
        var opened = nav.classList.toggle('clinic-bar__nav--open');
        toggle.setAttribute('aria-expanded', opened ? 'true' : 'false');
        toggle.setAttribute('aria-label', opened ? 'Закрыть меню' : 'Открыть меню');
      });

      document.addEventListener('keydown', function (event) {
        if (event.key === 'Escape' && nav.classList.contains('clinic-bar__nav--open')) {
          nav.classList.remove('clinic-bar__nav--open');
          toggle.setAttribute('aria-expanded', 'false');
          toggle.setAttribute('aria-label', 'Открыть меню');
          toggle.focus();
        }
      });

      nav.querySelectorAll('a').forEach(function (link) {
        link.addEventListener('click', function () {
          nav.classList.remove('clinic-bar__nav--open');
          toggle.setAttribute('aria-expanded', 'false');
          toggle.setAttribute('aria-label', 'Открыть меню');
        });
      });
    }
  }

  function initReveals() {
    var items = Array.prototype.slice.call(document.querySelectorAll('.reveal-item'));
    if (!items.length) return;

    if (prefersReduced || typeof window.IntersectionObserver !== 'function') {
      items.forEach(function (el) {
        el.classList.add('reveal-item--shown');
      });
      return;
    }

    var observer = new window.IntersectionObserver(
      function (entries) {
        entries.forEach(function (entry) {
          if (!entry.isIntersecting) return;
          var node = entry.target;
          var delay = Number(node.getAttribute('data-stagger')) || 0;
          window.setTimeout(function () {
            node.classList.add('reveal-item--shown');
          }, delay);
          observer.unobserve(node);
        });
      },
      { threshold: 0.08, rootMargin: '0px 0px -20px 0px' }
    );

    items.forEach(function (el) {
      var rect = el.getBoundingClientRect();
      if (rect.top < window.innerHeight * 0.96 && rect.bottom > 0) {
        var stagger = Number(el.getAttribute('data-stagger')) || 0;
        window.setTimeout(function () {
          el.classList.add('reveal-item--shown');
        }, stagger);
      } else {
        observer.observe(el);
      }
    });
  }

  function initQuickBookingJump() {
    var quickForm = document.getElementById('quick-booking-form');
    if (!quickForm) return;

    quickForm.addEventListener('submit', function (event) {
      event.preventDefault();
      var dirSelect = quickForm.querySelector('[name="quick_direction"]');
      var timeSelect = quickForm.querySelector('[name="quick_time"]');
      var targetForm = document.getElementById('appointment-form');

      if (targetForm) {
        var dirTarget = targetForm.querySelector('[name="direction"]');
        var slotTarget = targetForm.querySelector('[name="preferred_time"]');
        if (dirSelect && dirTarget) dirTarget.value = dirSelect.value;
        if (timeSelect && slotTarget) slotTarget.value = timeSelect.value;

        var section = document.getElementById('appointment');
        if (section) {
          if (lenisInstance && typeof lenisInstance.scrollTo === 'function') {
            lenisInstance.scrollTo(section, { offset: -84 });
          } else {
            section.scrollIntoView({ behavior: prefersReduced ? 'auto' : 'smooth' });
          }
        }
        window.setTimeout(function () {
          var nameInput = targetForm.querySelector('[name="client_name"]');
          if (nameInput) nameInput.focus();
        }, prefersReduced ? 40 : 420);
      }
    });
  }

  function initTreatmentPlanner() {
    var form = document.getElementById('planner-form');
    var totalEl = document.getElementById('planner-total');
    var termEl = document.getElementById('planner-term');
    var breakdownEl = document.getElementById('planner-breakdown');
    var unitsInput = document.getElementById('planner-units');
    var unitsVal = document.getElementById('planner-units-val');
    var unitsWrap = document.getElementById('planner-units-wrap');
    var sendBtn = document.getElementById('planner-send-btn');

    if (!form || !totalEl || !termEl || !breakdownEl) return;

    var latestPlanText = '';
    var latestDirection = 'Терапия и микроскоп';

    function update() {
      var goalInput = form.querySelector('input[name="plan_goal"]:checked');
      if (!goalInput) return;

      var baseLow = Number(goalInput.getAttribute('data-low')) || 0;
      var baseHigh = Number(goalInput.getAttribute('data-high')) || 0;
      var unitLabel = goalInput.getAttribute('data-unit-label') || 'Единиц лечения';
      var scalable = goalInput.getAttribute('data-scalable') === 'true';
      var visits = Number(goalInput.getAttribute('data-visits')) || 1;
      var goalName = goalInput.getAttribute('data-label') || '';
      latestDirection = goalInput.getAttribute('data-direction') || latestDirection;

      var units = 1;
      if (unitsInput && unitsWrap) {
        unitsWrap.hidden = !scalable;
        units = scalable ? Number(unitsInput.value) || 1 : 1;
        if (unitsVal) {
          unitsVal.textContent = units + '\u00a0шт.';
        }
        var legendEl = unitsWrap.querySelector('.planner__legend');
        if (legendEl) legendEl.textContent = unitLabel;
      }

      var low = baseLow * units;
      var high = baseHigh * units;
      var lines = [
        {
          title: goalName + (scalable && units > 1 ? ' × ' + units : ''),
          sum: low === high ? formatRub(low) : formatRub(low) + '–' + formatRub(high)
        }
      ];

      var extras = Array.prototype.slice.call(form.querySelectorAll('input[name="plan_extra"]:checked'));
      extras.forEach(function (box) {
        var price = Number(box.getAttribute('data-price')) || 0;
        var extraVisits = Number(box.getAttribute('data-visits')) || 0;
        var name = box.getAttribute('data-label') || '';
        low += price;
        high += price;
        visits += extraVisits;
        lines.push({ title: name, sum: formatRub(price) });
      });

      totalEl.textContent =
        low === high ? formatRub(low) : formatRub(low) + ' — ' + formatRub(high);
      var visitWord =
        visits === 1 ? 'визит' : visits >= 2 && visits <= 4 ? 'визита' : 'визитов';
      termEl.textContent =
        'Ориентировочно ' + visits + '\u00a0' + visitWord + ' · без скрытых доплат за расходники';

      breakdownEl.innerHTML = '';
      lines.forEach(function (line) {
        var li = document.createElement('li');
        var nameSpan = document.createElement('span');
        nameSpan.textContent = line.title;
        var sumSpan = document.createElement('span');
        sumSpan.className = 'mono-code';
        sumSpan.textContent = line.sum;
        li.appendChild(nameSpan);
        li.appendChild(sumSpan);
        breakdownEl.appendChild(li);
      });

      latestPlanText =
        'Предварительный расчёт: ' +
        lines.map(function (l) {
          return l.title;
        }).join(', ') +
        ' (' +
        totalEl.textContent +
        ', ~' +
        visits +
        ' ' +
        visitWord +
        ').';
    }

    form.addEventListener('change', update);
    if (unitsInput) unitsInput.addEventListener('input', update);

    if (sendBtn) {
      sendBtn.addEventListener('click', function () {
        var targetForm = document.getElementById('appointment-form');
        if (!targetForm) return;
        var dirTarget = targetForm.querySelector('[name="direction"]');
        var noteTarget = targetForm.querySelector('[name="comment"]');
        if (dirTarget) dirTarget.value = latestDirection;
        if (noteTarget) noteTarget.value = latestPlanText;

        var section = document.getElementById('appointment');
        if (section) {
          if (lenisInstance && typeof lenisInstance.scrollTo === 'function') {
            lenisInstance.scrollTo(section, { offset: -84 });
          } else {
            section.scrollIntoView({ behavior: prefersReduced ? 'auto' : 'smooth' });
          }
        }
        window.setTimeout(function () {
          var nameInput = targetForm.querySelector('[name="client_name"]');
          if (nameInput) nameInput.focus();
        }, prefersReduced ? 40 : 420);
      });
    }

    update();
  }

  function initPriceLedger() {
    var table = document.getElementById('price-table');
    if (!table) return;

    var searchInput = document.getElementById('price-search');
    var resetBtn = document.getElementById('price-reset-btn');
    var countEl = document.getElementById('price-count');
    var emptyRow = document.getElementById('price-empty-row');
    var pills = Array.prototype.slice.call(document.querySelectorAll('.filter-pill[data-category]'));
    var rows = Array.prototype.slice.call(table.querySelectorAll('tbody tr[data-code]'));

    var estimateList = document.getElementById('estimate-list');
    var estimateEmpty = document.getElementById('estimate-empty');
    var estimateSum = document.getElementById('estimate-sum');
    var estimateDuration = document.getElementById('estimate-duration');
    var clearBtn = document.getElementById('estimate-clear');
    var copyBtn = document.getElementById('estimate-copy');
    var bookLink = document.getElementById('estimate-book-link');
    var feedbackEl = document.getElementById('estimate-feedback');

    var activeCategory = 'all';
    var estimateMap = safeReadStorage(STORAGE_ESTIMATE_KEY, {});
    if (typeof estimateMap !== 'object' || estimateMap === null) {
      estimateMap = {};
    }

    function getServiceData(row) {
      return {
        code: row.getAttribute('data-code') || '',
        name: row.getAttribute('data-name') || '',
        price: Number(row.getAttribute('data-price')) || 0,
        minutes: Number(row.getAttribute('data-minutes')) || 30,
        category: row.getAttribute('data-category') || ''
      };
    }

    var catalog = {};
    rows.forEach(function (row) {
      var item = getServiceData(row);
      if (item.code) catalog[item.code] = item;
    });

    function saveEstimate() {
      safeWriteStorage(STORAGE_ESTIMATE_KEY, estimateMap);
    }

    function syncRowButtons() {
      rows.forEach(function (row) {
        var code = row.getAttribute('data-code');
        var btn = row.querySelector('.ledger__add-btn');
        if (!btn || !code) return;
        var qty = Number(estimateMap[code]) || 0;
        if (qty > 0) {
          btn.classList.add('ledger__add-btn--added');
          btn.setAttribute('aria-pressed', 'true');
          btn.textContent = 'В смете (' + qty + ')';
        } else {
          btn.classList.remove('ledger__add-btn--added');
          btn.setAttribute('aria-pressed', 'false');
          btn.textContent = 'В смету';
        }
      });
    }

    function renderEstimate() {
      if (!estimateList || !estimateSum || !estimateDuration || !estimateEmpty) return;
      estimateList.innerHTML = '';

      var keys = Object.keys(estimateMap).filter(function (k) {
        return catalog[k] && Number(estimateMap[k]) > 0;
      });

      if (!keys.length) {
        estimateEmpty.hidden = false;
        estimateList.hidden = true;
        estimateSum.textContent = formatRub(0);
        estimateDuration.textContent = 'Длительность: 0 мин';
        if (bookLink) bookLink.hidden = true;
        if (clearBtn) clearBtn.disabled = true;
        if (copyBtn) copyBtn.disabled = true;
        syncRowButtons();
        return;
      }

      estimateEmpty.hidden = true;
      estimateList.hidden = false;
      if (bookLink) bookLink.hidden = false;
      if (clearBtn) clearBtn.disabled = false;
      if (copyBtn) copyBtn.disabled = false;

      var total = 0;
      var totalMin = 0;

      keys.forEach(function (code) {
        var item = catalog[code];
        var qty = Number(estimateMap[code]) || 0;
        var lineSum = item.price * qty;
        total += lineSum;
        totalMin += item.minutes * qty;

        var li = document.createElement('li');
        li.className = 'estimate-item';

        var info = document.createElement('div');
        var nameP = document.createElement('p');
        nameP.className = 'estimate-item__name';
        nameP.textContent = item.name;
        var priceP = document.createElement('p');
        priceP.className = 'estimate-item__price';
        priceP.textContent = item.code + ' · ' + formatRub(lineSum);
        info.appendChild(nameP);
        info.appendChild(priceP);

        var qtyBox = document.createElement('div');
        qtyBox.className = 'qty-box';

        var minus = document.createElement('button');
        minus.type = 'button';
        minus.className = 'qty-box__btn';
        minus.setAttribute('aria-label', 'Уменьшить количество: ' + item.name);
        minus.textContent = '−';
        minus.addEventListener('click', function () {
          var next = (Number(estimateMap[code]) || 0) - 1;
          if (next <= 0) delete estimateMap[code];
          else estimateMap[code] = next;
          saveEstimate();
          renderEstimate();
        });

        var val = document.createElement('span');
        val.className = 'qty-box__val';
        val.textContent = String(qty);

        var plus = document.createElement('button');
        plus.type = 'button';
        plus.className = 'qty-box__btn';
        plus.setAttribute('aria-label', 'Увеличить количество: ' + item.name);
        plus.textContent = '+';
        plus.addEventListener('click', function () {
          estimateMap[code] = (Number(estimateMap[code]) || 0) + 1;
          saveEstimate();
          renderEstimate();
        });

        qtyBox.appendChild(minus);
        qtyBox.appendChild(val);
        qtyBox.appendChild(plus);

        li.appendChild(info);
        li.appendChild(qtyBox);
        estimateList.appendChild(li);
      });

      estimateSum.textContent = formatRub(total);
      var hours = Math.floor(totalMin / 60);
      var mins = totalMin % 60;
      var durationStr =
        hours > 0
          ? hours + '\u00a0ч' + (mins > 0 ? ' ' + mins + '\u00a0мин' : '')
          : mins + '\u00a0мин';
      estimateDuration.textContent = 'Ориентировочное время: ' + durationStr;
      syncRowButtons();
    }

    function applyFilters() {
      var query = searchInput ? searchInput.value.trim().toLowerCase() : '';
      var visible = 0;

      rows.forEach(function (row) {
        var cat = row.getAttribute('data-category') || '';
        var haystack = (
          row.getAttribute('data-code') +
          ' ' +
          row.getAttribute('data-name') +
          ' ' +
          row.textContent
        ).toLowerCase();
        var catOk = activeCategory === 'all' || cat === activeCategory;
        var qOk = !query || haystack.indexOf(query) !== -1;
        var show = catOk && qOk;
        row.hidden = !show;
        if (show) visible += 1;
      });

      if (emptyRow) emptyRow.hidden = visible > 0;
      if (countEl) {
        var noun =
          visible % 10 === 1 && visible % 100 !== 11
            ? 'позиция'
            : visible % 10 >= 2 && visible % 10 <= 4 && (visible % 100 < 10 || visible % 100 >= 20)
              ? 'позиции'
              : 'позиций';
        countEl.textContent = 'Найдено: ' + visible + '\u00a0' + noun;
      }
    }

    function buildEstimatePlainText() {
      var lines = ['Предварительная смета «Вереск» (демо-расчёт):'];
      var total = 0;
      Object.keys(estimateMap).forEach(function (code) {
        if (!catalog[code]) return;
        var qty = Number(estimateMap[code]) || 0;
        if (qty <= 0) return;
        var item = catalog[code];
        var sum = item.price * qty;
        total += sum;
        lines.push('- ' + item.code + ' ' + item.name + ' × ' + qty + ' — ' + formatRub(sum));
      });
      lines.push('Итого: ' + formatRub(total));
      return lines.join('\n');
    }

    rows.forEach(function (row) {
      var btn = row.querySelector('.ledger__add-btn');
      var code = row.getAttribute('data-code');
      if (!btn || !code) return;
      btn.addEventListener('click', function () {
        if (estimateMap[code]) {
          delete estimateMap[code];
        } else {
          estimateMap[code] = 1;
        }
        saveEstimate();
        renderEstimate();
        if (feedbackEl) feedbackEl.textContent = '';
      });
    });

    pills.forEach(function (pill) {
      pill.addEventListener('click', function () {
        activeCategory = pill.getAttribute('data-category') || 'all';
        pills.forEach(function (other) {
          other.setAttribute('aria-pressed', other === pill ? 'true' : 'false');
        });
        applyFilters();
      });
    });

    if (searchInput) {
      searchInput.addEventListener('input', applyFilters);
    }

    if (resetBtn) {
      resetBtn.addEventListener('click', function () {
        if (searchInput) searchInput.value = '';
        activeCategory = 'all';
        pills.forEach(function (other) {
          other.setAttribute(
            'aria-pressed',
            other.getAttribute('data-category') === 'all' ? 'true' : 'false'
          );
        });
        applyFilters();
        if (searchInput) searchInput.focus();
      });
    }

    if (clearBtn) {
      clearBtn.addEventListener('click', function () {
        estimateMap = {};
        saveEstimate();
        renderEstimate();
        if (feedbackEl) feedbackEl.textContent = 'Смета очищена.';
      });
    }

    if (copyBtn) {
      copyBtn.addEventListener('click', function () {
        var text = buildEstimatePlainText();
        if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
          navigator.clipboard
            .writeText(text)
            .then(function () {
              if (feedbackEl) feedbackEl.textContent = 'Список скопирован в буфер обмена.';
            })
            .catch(function () {
              if (feedbackEl) feedbackEl.textContent = 'Не удалось скопировать автоматически.';
            });
        } else if (feedbackEl) {
          feedbackEl.textContent = 'Смета готова к передаче в форму записи.';
        }
      });
    }

    if (bookLink) {
      bookLink.addEventListener('click', function () {
        safeWriteStorage(STORAGE_DRAFT_KEY, {
          comment: buildEstimatePlainText()
        });
      });
    }

    applyFilters();
    renderEstimate();
  }

  function initDoctorFiltersAndDialog() {
    var filterPills = Array.prototype.slice.call(
      document.querySelectorAll('.filter-pill[data-specialty]')
    );
    var cards = Array.prototype.slice.call(document.querySelectorAll('.doctor-plate[data-specialty]'));
    var countEl = document.getElementById('doctors-count');

    if (filterPills.length && cards.length) {
      filterPills.forEach(function (pill) {
        pill.addEventListener('click', function () {
          var spec = pill.getAttribute('data-specialty') || 'all';
          filterPills.forEach(function (other) {
            other.setAttribute('aria-pressed', other === pill ? 'true' : 'false');
          });
          var visible = 0;
          cards.forEach(function (card) {
            var match = spec === 'all' || card.getAttribute('data-specialty') === spec;
            card.hidden = !match;
            if (match) visible += 1;
          });
          if (countEl) {
            countEl.textContent = 'Показано специалистов: ' + visible;
          }
        });
      });
    }

    var dialog = document.getElementById('schedule-dialog');
    if (!dialog || typeof dialog.showModal !== 'function') return;

    // Light-dismiss fallback when closedby is unavailable
    if (!('closedBy' in HTMLDialogElement.prototype)) {
      var isOutside = function (event) {
        var rect = dialog.getBoundingClientRect();
        return (
          event.clientX < rect.left ||
          event.clientX > rect.right ||
          event.clientY < rect.top ||
          event.clientY > rect.bottom
        );
      };
      var pressedOutside = false;
      dialog.addEventListener('pointerdown', function (event) {
        pressedOutside = isOutside(event);
      });
      dialog.addEventListener('pointerup', function (event) {
        if (pressedOutside && isOutside(event)) dialog.close();
      });
    }

    var dialogTitle = document.getElementById('schedule-dialog-title');
    var dialogRole = document.getElementById('schedule-dialog-role');
    var slotGrid = document.getElementById('dialog-slots');
    var dialogForm = document.getElementById('dialog-booking-form');
    var dialogStatus = document.getElementById('dialog-status');
    var dialogSlotInput = document.getElementById('dialog-selected-slot');
    var dialogDoctorInput = document.getElementById('dialog-doctor-name');

    var triggers = Array.prototype.slice.call(document.querySelectorAll('[data-open-schedule]'));
    triggers.forEach(function (btn) {
      btn.addEventListener('click', function () {
        var docName = btn.getAttribute('data-doctor-name') || 'Врач клиники';
        var docRole = btn.getAttribute('data-doctor-role') || '';
        var rawSlots = btn.getAttribute('data-slots') || '';
        var slots = rawSlots.split('|').filter(Boolean);

        if (dialogTitle) dialogTitle.textContent = docName;
        if (dialogRole) dialogRole.textContent = docRole;
        if (dialogDoctorInput) dialogDoctorInput.value = docName;
        if (dialogStatus) dialogStatus.textContent = '';

        if (slotGrid) {
          slotGrid.innerHTML = '';
          slots.forEach(function (slot, idx) {
            var sBtn = document.createElement('button');
            sBtn.type = 'button';
            sBtn.className = 'slot-btn';
            sBtn.setAttribute('aria-pressed', idx === 0 ? 'true' : 'false');
            sBtn.textContent = slot;
            if (idx === 0 && dialogSlotInput) dialogSlotInput.value = slot;

            sBtn.addEventListener('click', function () {
              slotGrid.querySelectorAll('.slot-btn').forEach(function (o) {
                o.setAttribute('aria-pressed', 'false');
              });
              sBtn.setAttribute('aria-pressed', 'true');
              if (dialogSlotInput) dialogSlotInput.value = slot;
            });
            slotGrid.appendChild(sBtn);
          });
        }

        dialog.showModal();
      });
    });

    dialog.addEventListener('close', function () {
      dialog.returnValue = '';
    });

    if (dialogForm && dialogStatus) {
      dialogForm.addEventListener('submit', function (event) {
        event.preventDefault();
        var nameInput = dialogForm.querySelector('[name="patient_name"]');
        var phoneInput = dialogForm.querySelector('[name="patient_phone"]');
        var pName = nameInput ? nameInput.value.trim() : '';
        var pPhone = phoneInput ? phoneInput.value.trim() : '';
        var chosenSlot = dialogSlotInput ? dialogSlotInput.value : '';
        var chosenDoc = dialogDoctorInput ? dialogDoctorInput.value : '';

        if (!pName || pPhone.replace(/\D/g, '').length < 10) {
          dialogStatus.className = 'form-status form-status--error';
          dialogStatus.textContent = 'Укажите имя и контактный телефон (не менее 10 цифр).';
          return;
        }

        dialogStatus.className = 'form-status';
        dialogStatus.textContent =
          'Демо-запись сохранена: ' +
          pName +
          ', приём у специалиста «' +
          chosenDoc +
          '» (' +
          chosenSlot +
          '). В боевом сайте данные уходят в МИС клиники.';
        dialogForm.reset();
      });
    }
  }

  function initAppointmentForm() {
    var form = document.getElementById('appointment-form');
    var status = document.getElementById('appointment-status');
    if (!form || !status) return;

    var draft = safeReadStorage(STORAGE_DRAFT_KEY, null);
    if (draft && draft.comment) {
      var commentEl = form.querySelector('[name="comment"]');
      if (commentEl && !commentEl.value) {
        commentEl.value = draft.comment;
      }
      safeWriteStorage(STORAGE_DRAFT_KEY, null);
    }

    var nameInput = form.querySelector('[name="client_name"]');
    var phoneInput = form.querySelector('[name="client_phone"]');
    var consentInput = form.querySelector('[name="consent"]');

    function setError(input, msg) {
      if (!input) return;
      var errEl = form.querySelector('[data-error-for="' + input.name + '"]');
      if (msg) {
        input.classList.add('form-control--invalid');
        input.setAttribute('aria-invalid', 'true');
        if (errEl) errEl.textContent = msg;
      } else {
        input.classList.remove('form-control--invalid');
        input.removeAttribute('aria-invalid');
        if (errEl) errEl.textContent = '';
      }
    }

    function validateField(input) {
      if (!input) return true;
      if (input.name === 'client_name') {
        var nameOk = input.value.trim().length >= 2;
        setError(input, nameOk ? '' : 'Введите имя (от 2 букв).');
        return nameOk;
      }
      if (input.name === 'client_phone') {
        var digits = input.value.replace(/\D/g, '');
        var phoneOk = digits.length >= 10 && digits.length <= 15;
        setError(input, phoneOk ? '' : 'Введите номер телефона (минимум 10 цифр).');
        return phoneOk;
      }
      if (input.name === 'consent') {
        var ok = Boolean(input.checked);
        setError(input, ok ? '' : 'Подтвердите согласие на обработку демо-заявки.');
        return ok;
      }
      return true;
    }

    [nameInput, phoneInput].forEach(function (input) {
      if (!input) return;
      input.addEventListener('blur', function () {
        if (input.value.trim().length > 0) validateField(input);
      });
      input.addEventListener('input', function () {
        if (input.getAttribute('aria-invalid') === 'true') validateField(input);
      });
    });

    if (consentInput) {
      consentInput.addEventListener('change', function () {
        if (consentInput.getAttribute('aria-invalid') === 'true') validateField(consentInput);
      });
    }

    form.addEventListener('submit', function (event) {
      event.preventDefault();
      var okName = validateField(nameInput);
      var okPhone = validateField(phoneInput);
      var okConsent = validateField(consentInput);

      if (!okName || !okPhone || !okConsent) {
        status.className = 'form-status form-status--error';
        status.textContent = 'Проверьте выделенные поля перед отправкой.';
        var firstBad = !okName ? nameInput : !okPhone ? phoneInput : consentInput;
        if (firstBad) firstBad.focus();
        return;
      }

      var dirEl = form.querySelector('[name="direction"]');
      var timeEl = form.querySelector('[name="preferred_time"]');
      var clientName = nameInput.value.trim();
      var dirText = dirEl ? dirEl.value : 'первичный осмотр';
      var timeText = timeEl ? timeEl.value : 'ближайшее время';

      status.className = 'form-status';
      status.textContent =
        clientName +
        ', заявка на «' +
        dirText +
        '» (' +
        timeText +
        ') принята в демонстрационном режиме. Сообщения никуда не отправляются.';
      form.reset();
    });
  }

  document.addEventListener('DOMContentLoaded', function () {
    lenisInstance = initLenis();
    initHeader();
    initReveals();
    initQuickBookingJump();
    initTreatmentPlanner();
    initPriceLedger();
    initDoctorFiltersAndDialog();
    initAppointmentForm();
  });
})();
