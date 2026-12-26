import { Badge, Card, Stack } from '@najimu/ui/hono';
import type { Child } from 'hono/jsx';

import { CHECKS, useResults, type Check } from './results';

type Props = {
  check: Check;
  /** やること。上から順に */
  steps: Child[];
  /** 何が起きれば成功か */
  success: string;
  /** この端末ではできない理由 */
  unable?: string | undefined;
  children?: Child;
};

/** 1 つの確認。やることと、何が起きれば成功かを、この画面だけで分かるように出す */
export function CheckCard({ check, steps, success, unable, children }: Props) {
  const done = useResults()[check] !== undefined;
  const badge = done ? (
    <Badge tone="success">できた</Badge>
  ) : unable === undefined ? (
    <Badge>まだ</Badge>
  ) : (
    <Badge>対象外</Badge>
  );
  return (
    <Card id={check} title={CHECKS[check]} level={2} actions={badge}>
      {unable === undefined || done ? (
        <Stack>
          <ol>
            {steps.map((step, at) => (
              <li key={at}>{step}</li>
            ))}
          </ol>
          <p>
            <strong>成功：</strong>
            {success}
          </p>
          {children}
        </Stack>
      ) : (
        <p>{unable}</p>
      )}
    </Card>
  );
}
