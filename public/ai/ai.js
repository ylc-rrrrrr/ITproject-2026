document.addEventListener('DOMContentLoaded', () => {
  const form = document.getElementById('ai-question-form');
  const input = document.getElementById('ai-question-input');
  const charCount = document.getElementById('ai-char-count');
  const submitBtn = document.getElementById('ai-submit-btn');
  const clearBtn = document.getElementById('ai-clear-btn');
  const loadingBox = document.getElementById('ai-loading');
  const errorBox = document.getElementById('ai-error-box');
  const answerSection = document.getElementById('ai-answer-section');
  const answerModel = document.getElementById('ai-answer-model');
  const answerContent = document.getElementById('ai-answer-content');

  if (!form || !input || !charCount || !submitBtn || !clearBtn) {
    return;
  }

  const maxLength = Number(charCount.dataset.max) || 1000;
  let isSubmitting = false;

  const updateCharCount = () => {
    const length = input.value.length;
    charCount.textContent = `${length} / ${maxLength}`;
    charCount.classList.toggle('is-over', length > maxLength);
  };

  const showError = (message) => {
    errorBox.textContent = message;
    errorBox.hidden = false;
  };

  const hideError = () => {
    errorBox.textContent = '';
    errorBox.hidden = true;
  };

  const hideAnswer = () => {
    answerContent.textContent = '';
    answerModel.textContent = '';
    answerSection.hidden = true;
  };

  const setSubmittingState = (submitting) => {
    isSubmitting = submitting;
    input.disabled = submitting;
    submitBtn.disabled = submitting;
    clearBtn.disabled = submitting;
    loadingBox.hidden = !submitting;
  };

  input.addEventListener('input', () => {
    updateCharCount();
    if (!errorBox.hidden) {
      hideError();
    }
  });

  clearBtn.addEventListener('click', () => {
    if (isSubmitting) return;
    input.value = '';
    updateCharCount();
    hideError();
    hideAnswer();
    input.focus();
  });

  form.addEventListener('submit', async (event) => {
    event.preventDefault();

    if (isSubmitting) {
      return;
    }

    const rawValue = input.value;
    const trimmedValue = rawValue.trim();

    if (trimmedValue.length === 0) {
      hideAnswer();
      showError('質問内容を入力してください。');
      input.focus();
      return;
    }

    if (trimmedValue.length > maxLength) {
      hideAnswer();
      showError(`質問は${maxLength.toLocaleString()}文字以内で入力してください。`);
      input.focus();
      return;
    }

    hideError();
    hideAnswer();
    setSubmittingState(true);

    try {
      const response = await fetch('/ai/ask', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Accept: 'application/json',
        },
        body: JSON.stringify({ question: trimmedValue }),
      });

      let result = null;
      try {
        result = await response.json();
      } catch {
        result = null;
      }

      if (!response.ok || !result || !result.success) {
        const message =
          result?.error?.message ||
          'サーバーとの通信中にエラーが発生しました。時間をおいて再度お試しください。';
        showError(message);
        return;
      }

      answerContent.textContent = result.data.answer;
      answerModel.textContent = result.data.model ? `Model: ${result.data.model}` : '';
      answerSection.hidden = false;
    } catch {
      showError('ネットワークエラーが発生しました。接続状況を確認して再度お試しください。');
    } finally {
      setSubmittingState(false);
    }
  });

  updateCharCount();
});
