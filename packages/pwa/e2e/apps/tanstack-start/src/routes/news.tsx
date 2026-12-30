import { createFileRoute } from '@tanstack/react-router';
import { createServerFn } from '@tanstack/react-start';

const title = createServerFn().handler(() => 'news');

export const Route = createFileRoute('/news')({ loader: () => title(), component: News });

function News() {
  return <h1>{Route.useLoaderData()}</h1>;
}
