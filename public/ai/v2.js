document.addEventListener('DOMContentLoaded', () => {
  const createConvForm = document.getElementById('v2-create-conv-form');
  const titleInput = document.getElementById('v2-conv-title-input');
  const titleCount = document.getElementById('v2-title-count');
  const createConvBtn = document.getElementById('v2-create-conv-btn');
  const conversationList = document.getElementById('v2-conversation-list');

  const activeConvTitle = document.getElementById('v2-active-conv-title');
  const turnsContainer = document.getElementById('v2-turns-container');
  const loadingBox = document.getElementById('v2-loading');
  const errorBox = document.getElementById('v2-error-box');

  const askForm = document.getElementById('v2-ask-form');
  const questionInput = document.getElementById('v2-question-input');
  const questionCount = document.getElementById('v2-question-count');
  const askBtn = document.getElementById('v2-ask-btn');

  if (!createConvForm || !titleInput || !conversationList || !askForm || !questionInput) {
    return;
  }

  const MAX_TITLE = Number(titleCount?.dataset.max) || 50;
  const MAX_QUESTION = Number(questionCount?.dataset.max) || 2000;
  const STORAGE_KEY = 'ai_v2_selected_conversation_id';

  let conversations = [];
  let activeConversationId = null;
  let isBusy = false;

  const countCodePoints = (str) => Array.from(str).length;

  const updateTitleCounter = () => {
    const len = countCodePoints(titleInput.value);
    titleCount.textContent = `${len} / ${MAX_TITLE}`;
    titleCount.classList.toggle('is-over', len > MAX_TITLE);
  };

  const updateQuestionCounter = () => {
    const len = countCodePoints(questionInput.value);
    questionCount.textContent = `${len} / ${MAX_QUESTION}`;
    questionCount.classList.toggle('is-over', len > MAX_QUESTION);
  };

  const showError = (msg) => {
    errorBox.textContent = msg;
    errorBox.hidden = false;
  };

  const hideError = () => {
    errorBox.textContent = '';
    errorBox.hidden = true;
  };

  const setBusy = (busy) => {
    isBusy = busy;
    titleInput.disabled = busy;
    createConvBtn.disabled = busy;
    questionInput.disabled = busy;
    askBtn.disabled = busy || activeConversationId === null;
    loadingBox.hidden = !busy;
    const convButtons = conversationList.querySelectorAll('button');
    convButtons.forEach((btn) => {
      btn.disabled = busy;
    });
  };

  const persistSelectedId = (id) => {
    activeConversationId = id;
    const url = new URL(window.location.href);
    if (id !== null) {
      url.searchParams.set('conversationId', String(id));
      try {
        sessionStorage.setItem(STORAGE_KEY, String(id));
      } catch {
        // storage unavailable
      }
    } else {
      url.searchParams.delete('conversationId');
    }
    window.history.replaceState({}, '', url.toString());
    askBtn.disabled = isBusy || activeConversationId === null;
  };

  const getInitialConversationId = () => {
    const urlParams = new URLSearchParams(window.location.search);
    const fromUrl = Number(urlParams.get('conversationId'));
    if (Number.isInteger(fromUrl) && fromUrl > 0) {
      return fromUrl;
    }
    try {
      const fromStorage = Number(sessionStorage.getItem(STORAGE_KEY));
      if (Number.isInteger(fromStorage) && fromStorage > 0) {
        return fromStorage;
      }
    } catch {
      // ignore
    }
    return null;
  };

  const renderConversationList = () => {
    conversationList.innerHTML = '';
    if (conversations.length === 0) {
      const emptyLi = document.createElement('li');
      emptyLi.className = 'empty-state';
      emptyLi.textContent = '会話はまだありません。';
      conversationList.appendChild(emptyLi);
      return;
    }

    conversations.forEach((conv) => {
      const li = document.createElement('li');
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'conversation-item-btn';
      if (conv.id === activeConversationId) {
        btn.classList.add('is-active');
      }
      btn.textContent = conv.title;
      btn.disabled = isBusy;
      btn.addEventListener('click', () => {
        if (isBusy || conv.id === activeConversationId) return;
        selectConversation(conv.id);
      });
      li.appendChild(btn);
      conversationList.appendChild(li);
    });
  };

  const renderTurns = (turns) => {
    turnsContainer.innerHTML = '';
    if (!turns || turns.length === 0) {
      const emptyDiv = document.createElement('div');
      emptyDiv.className = 'empty-state';
      emptyDiv.textContent = 'この会話にはまだ質問がありません。下の入力欄から最初の質問を送信してください。';
      turnsContainer.appendChild(emptyDiv);
      return;
    }

    turns.forEach((turn) => {
      const block = document.createElement('div');
      block.className = 'turn-block';

      const userDiv = document.createElement('div');
      userDiv.className = 'turn-user';
      const userRole = document.createElement('div');
      userRole.className = 'turn-role';
      userRole.textContent = 'あなたの質問';
      const userText = document.createElement('div');
      userText.className = 'turn-text';
      userText.textContent = turn.question;
      userDiv.appendChild(userRole);
      userDiv.appendChild(userText);

      const aiDiv = document.createElement('div');
      aiDiv.className = 'turn-ai';
      const aiRole = document.createElement('div');
      aiRole.className = 'turn-role';
      aiRole.textContent = turn.model ? `AIの回答 (${turn.model})` : 'AIの回答';
      const aiText = document.createElement('div');
      aiText.className = 'turn-text';
      aiText.textContent = turn.answer;
      aiDiv.appendChild(aiRole);
      aiDiv.appendChild(aiText);

      block.appendChild(userDiv);
      block.appendChild(aiDiv);
      turnsContainer.appendChild(block);
    });

    turnsContainer.scrollTop = turnsContainer.scrollHeight;
  };

  const loadConversations = async () => {
    const res = await fetch('/api/ai/v2/conversations', {
      headers: { Accept: 'application/json' },
    });
    const body = await res.json().catch(() => null);
    if (!res.ok || !body || !body.success) {
      throw new Error(body?.error?.message || '会話一覧の取得に失敗しました。');
    }
    conversations = body.data.conversations || [];
  };

  const selectConversation = async (id) => {
    hideError();
    setBusy(true);
    try {
      const res = await fetch(`/api/ai/v2/conversations/${id}/turns`, {
        headers: { Accept: 'application/json' },
      });
      const body = await res.json().catch(() => null);
      if (!res.ok || !body || !body.success) {
        showError(body?.error?.message || '会話履歴の取得に失敗しました。');
        return;
      }
      persistSelectedId(body.data.conversation.id);
      activeConvTitle.textContent = body.data.conversation.title;
      renderConversationList();
      renderTurns(body.data.turns);
    } catch {
      showError('通信エラーが発生しました。接続を確認して再度お試しください。');
    } finally {
      setBusy(false);
    }
  };

  createConvForm.addEventListener('submit', async (event) => {
    event.preventDefault();
    if (isBusy) return;

    const trimmed = titleInput.value.trim();
    const len = countCodePoints(trimmed);
    if (len < 1 || len > MAX_TITLE) {
      showError(`会話名は1〜${MAX_TITLE}文字で入力してください。`);
      titleInput.focus();
      return;
    }

    hideError();
    setBusy(true);

    try {
      const res = await fetch('/api/ai/v2/conversations', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Accept: 'application/json',
        },
        body: JSON.stringify({ title: trimmed }),
      });
      const body = await res.json().catch(() => null);
      if (!res.ok || !body || !body.success) {
        showError(body?.error?.message || '会話の作成に失敗しました。');
        return;
      }

      titleInput.value = '';
      updateTitleCounter();

      const created = body.data.conversation;
      await loadConversations();
      persistSelectedId(created.id);
      activeConvTitle.textContent = created.title;
      renderConversationList();
      renderTurns([]);
      questionInput.focus();
    } catch {
      showError('通信エラーが発生しました。接続を確認して再度お試しください。');
    } finally {
      setBusy(false);
    }
  });

  askForm.addEventListener('submit', async (event) => {
    event.preventDefault();
    if (isBusy) return;

    if (activeConversationId === null) {
      showError('先に会話を選択するか、新しい会話を作成してください。');
      return;
    }

    const trimmed = questionInput.value.trim();
    const len = countCodePoints(trimmed);
    if (len < 1 || len > MAX_QUESTION) {
      showError(`質問は1〜${MAX_QUESTION.toLocaleString()}文字で入力してください。`);
      questionInput.focus();
      return;
    }

    hideError();
    setBusy(true);

    try {
      const res = await fetch(`/api/ai/v2/conversations/${activeConversationId}/turns`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Accept: 'application/json',
        },
        body: JSON.stringify({ question: trimmed }),
      });
      const body = await res.json().catch(() => null);
      if (!res.ok || !body || !body.success) {
        // 失敗時は質問入力を保持し、自動再送しない
        showError(body?.error?.message || '質問の送信に失敗しました。時間をおいて再度お試しください。');
        return;
      }

      questionInput.value = '';
      updateQuestionCounter();

      await loadConversations();
      const turnsRes = await fetch(`/api/ai/v2/conversations/${activeConversationId}/turns`, {
        headers: { Accept: 'application/json' },
      });
      const turnsBody = await turnsRes.json().catch(() => null);
      renderConversationList();
      if (turnsRes.ok && turnsBody?.success) {
        renderTurns(turnsBody.data.turns);
      }
    } catch {
      // ネットワーク失敗時も入力を保持し、自動再送しない
      showError('ネットワークエラーが発生しました。接続を確認して再度お試しください。');
    } finally {
      setBusy(false);
    }
  });

  titleInput.addEventListener('input', () => {
    updateTitleCounter();
    if (!errorBox.hidden) hideError();
  });

  questionInput.addEventListener('input', () => {
    updateQuestionCounter();
    if (!errorBox.hidden) hideError();
  });

  const init = async () => {
    updateTitleCounter();
    updateQuestionCounter();
    setBusy(true);
    try {
      await loadConversations();
      const targetId = getInitialConversationId();
      const exists = conversations.some((c) => c.id === targetId);
      renderConversationList();
      if (exists && targetId !== null) {
        setBusy(false);
        await selectConversation(targetId);
        return;
      }
    } catch (err) {
      showError(err instanceof Error ? err.message : '初期データの読み込みに失敗しました。');
    } finally {
      setBusy(false);
    }
  };

  init();
});
