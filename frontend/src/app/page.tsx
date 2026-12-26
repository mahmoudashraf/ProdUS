import Welcome from '@/features/landing/Welcome';

export const metadata = {
  title: 'ProdUS | Check your product before launch',
  description:
    'Review your GitHub code, prioritize fixes and verify changes with your team or an expert. Still at the idea stage? Explore your idea privately.',
};

export default function HomePage() {
  return <Welcome />;
}
