import { Fragment, type ReactNode } from 'react';
import styles from '../terms.module.css';
import { COMPUTE_SHARING_TERMS_MARKDOWN, parseComputeSharingTerms } from '../compute-sharing-content.mjs';

function inlineMarkdown(text: string): ReactNode[] {
  return text.split(/(\*\*[^*]+\*\*)/g).map((part, index) =>
    part.startsWith('**') && part.endsWith('**')
      ? <strong key={index}>{part.slice(2, -2)}</strong>
      : <Fragment key={index}>{part}</Fragment>,
  );
}

export function ComputeSharingTermsDocument() {
  return <div className={styles.legal} data-terms-revision="2026-12-05" lang="ja" dir="ltr">
    {parseComputeSharingTerms(COMPUTE_SHARING_TERMS_MARKDOWN).map((block, index) => {
      if (block.kind === 'heading') {
        const Heading = index === 0 ? 'h1' : 'h2';
        return <Heading key={index}>{inlineMarkdown(block.text)}</Heading>;
      }
      if (block.kind === 'ordered') {
        return <ol key={index} start={block.items[0]?.number ?? 1}>
          {block.items.map(item => <li key={item.number}>{inlineMarkdown(item.text)}</li>)}
        </ol>;
      }
      return <p key={index}>{inlineMarkdown(block.text)}</p>;
    })}
  </div>;
}
