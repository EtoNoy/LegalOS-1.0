import { useEffect, useState } from 'react';

type Props = { file: Blob; name: string; onExpire: () => void };

// Create the temporary URL only for a mounted preview. Late responses for
// closed records never create URLs. The deadline survives background tabs.
export function DocumentPreview({ file, name, onExpire }: Props) {
  const [source, setSource] = useState<{ file: Blob; url: string } | null>(null);
  useEffect(() => {
    const url = URL.createObjectURL(file);
    setSource({ file, url });
    const deadline = Date.now() + 60_000;
    const check = () => { if (Date.now() >= deadline) onExpire(); };
    const timer = window.setTimeout(onExpire, 60_000);
    document.addEventListener('visibilitychange', check);
    window.addEventListener('pageshow', check);
    return () => {
      document.removeEventListener('visibilitychange', check);
      window.removeEventListener('pageshow', check);
      window.clearTimeout(timer);
      URL.revokeObjectURL(url);
    };
  }, [file, onExpire]);
  if (!source || source.file !== file) return <p role="status">Preparing preview…</p>;
  return file.type === 'application/pdf'
    ? <iframe className="document-inline-preview" title={name} src={source.url} referrerPolicy="no-referrer"/>
    : <img className="document-inline-image-preview" src={source.url} alt={name}/>;
}
