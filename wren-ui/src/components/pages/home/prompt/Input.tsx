import { useEffect, useRef, useState } from 'react';
import { Input, Button, message, Tooltip } from 'antd';
import styled from 'styled-components';
import { attachLoading } from '@/utils/helper';
import PaperClipOutlined from '@ant-design/icons/PaperClipOutlined';

const PromptButton = styled(Button)`
  min-width: 72px;
  height: 40px;
  border-radius: 10px;
  font-weight: 600;
  padding: 0 18px;
`;

const PromptRow = styled.div`
  display: flex;
  align-items: center;
  gap: 10px;
  width: 100%;

  .prompt-textarea {
    flex: 1;
  }

  .prompt-textarea textarea {
    min-height: 40px !important;
    padding: 10px 12px;
    border-radius: 12px;
    line-height: 20px;
  }

  .prompt-icon-btn {
    width: 44px;
    height: 40px;
    border-radius: 10px;
  }
`;

interface Props {
  question: string;
  isProcessing: boolean;
  onAsk: (value: string) => Promise<void>;
  inputProps: {
    placeholder?: string;
  };
}

export default function PromptInput(props: Props) {
  const { onAsk, isProcessing, question, inputProps } = props;
  const $promptInput = useRef<HTMLTextAreaElement>(null);
  const $fileInput = useRef<HTMLInputElement>(null);
  const [inputValue, setInputValue] = useState('');
  const [innerLoading, setInnerLoading] = useState(false);
  const [uploading, setUploading] = useState(false);

  useEffect(() => {
    if (question) setInputValue(question);
  }, [question]);

  useEffect(() => {
    if (!isProcessing) {
      $promptInput.current?.focus();
      setInputValue('');
    }
  }, [isProcessing]);

  const syncInputValue = (event) => {
    setInputValue(event.target.value);
  };

  const handleAsk = () => {
    const trimmedValue = inputValue.trim();
    if (!trimmedValue) return;
    const startAsking = attachLoading(onAsk, setInnerLoading);
    startAsking(trimmedValue);
  };

  const inputEnter = (event: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (event.shiftKey) return;
    event.preventDefault();
    handleAsk();
  };

  const isDisabled = innerLoading || isProcessing || uploading;

  const arrayBufferToBase64 = (ab: ArrayBuffer) => {
    const bytes = new Uint8Array(ab);
    let binary = '';
    const chunkSize = 0x8000;
    for (let i = 0; i < bytes.length; i += chunkSize) {
      binary += String.fromCharCode(...bytes.subarray(i, i + chunkSize));
    }
    return btoa(binary);
  };

  const handleAttachClick = () => {
    if (isDisabled || uploading) return;
    $fileInput.current?.click();
  };

  const handleFileSelected = async (
    event: React.ChangeEvent<HTMLInputElement>,
  ) => {
    const file = event.target.files?.[0];
    // reset so selecting the same file twice still triggers onChange
    event.target.value = '';
    if (!file) return;

    const ext = (file.name.split('.').pop() || '').toLowerCase();
    if (!['csv', 'tsv', 'txt', 'xlsx'].includes(ext)) {
      message.error('Поддерживаемые файлы: .csv, .tsv, .xlsx');
      return;
    }
    if (file.size > 20 * 1024 * 1024) {
      message.error('Файл слишком большой (макс. 20 МБ)');
      return;
    }

    const key = 'import-dataset';
    try {
      setUploading(true);
      message.loading({ key, content: 'Импортирую таблицу...', duration: 0 });

      const ab = await file.arrayBuffer();
      const fileBase64 = arrayBufferToBase64(ab);

      const resp = await fetch('/api/v1/import_dataset', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ fileName: file.name, fileBase64 }),
      });
      const payload = await resp.json();
      if (!resp.ok) {
        throw new Error(payload?.error || 'Импорт не удался');
      }

      const fullName = `${payload.schema}.${payload.table}`;
      message.success({
        key,
        content: `Импортировано: ${fullName} (${payload.rowCount} строк)`,
      });

      // Auto-run a helpful analysis prompt so the AI immediately works with the uploaded file.
      const cols = Array.isArray(payload.columns)
        ? payload.columns
            .slice(0, 40)
            .map((c) => `${c.name} (${c.type})`)
            .join(', ')
        : '';

      const autoPrompt = `Я загрузил файл в таблицу ${fullName}.\n\n1) Покажи первые 20 строк.\n2) Опиши, что означает каждая колонка (если можно) и какие типы данных.\n3) Дай краткую сводку/интересные наблюдения.\n4) Предложи 3 вопроса к данным и построй 2-3 графика в виде дэшборда.\n\nКолонки: ${cols}`;

      const startAsking = attachLoading(onAsk, setInnerLoading);
      await startAsking(autoPrompt);
      setTimeout(() => $promptInput.current?.focus(), 50);
    } catch (e: any) {
      message.error({ key, content: e?.message || 'Импорт не удался' });
    } finally {
      setUploading(false);
    }
  };

  return (
    <PromptRow>
      <Input.TextArea
        ref={$promptInput}
        className="prompt-textarea"
        // disable grammarly
        data-gramm="false"
        size="large"
        autoSize
        value={inputValue}
        onInput={syncInputValue}
        onPressEnter={inputEnter}
        disabled={isDisabled}
        {...inputProps}
      />
      <input
        ref={$fileInput}
        type="file"
        accept=".csv,.tsv,.txt,.xlsx"
        style={{ display: 'none' }}
        onChange={handleFileSelected}
      />
      <Tooltip title="Прикрепить CSV/Excel и импортировать в Postgres">
        <Button
          size="large"
          className="prompt-icon-btn"
          icon={<PaperClipOutlined />}
          onClick={handleAttachClick}
          disabled={isDisabled}
          loading={uploading}
        />
      </Tooltip>
      <PromptButton
        type="primary"
        size="large"
        onClick={handleAsk}
        disabled={isDisabled}
      >
        Спросить
      </PromptButton>
    </PromptRow>
  );
}
