import { CropTabs } from './CropTabs';

type Option<T extends string> = { value: T; label: string };

type Props<T extends string> = {
  options: Option<T>[];
  value: T;
  onChange: (value: T) => void;
};

// Choix exclusif sur une ligne : la découpe du dégradé glisse jusqu'à l'option choisie.
export function SegmentedControl<T extends string>({ options, value, onChange }: Props<T>) {
  return <CropTabs options={options} value={value} onChange={onChange} height={52} role="radio" />;
}
