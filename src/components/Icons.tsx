/**
 * Апп-ын вектор дүрсүүд — emoji-ийн оронд. Бүгд нэг загвар: 24×24 тор, 1.75px зураас,
 * дугуй төгсгөл, дүүргэлтгүй (`currentColor`). Хэмжээ 16–24px.
 */
import type { SVGProps } from 'react';
import { ICON_PATHS, ICON_STROKE, type IconName } from '../lib/iconPaths';

export interface IconProps extends Omit<SVGProps<SVGSVGElement>, 'name'> {
  /** px; анхдагч 20. */
  size?: number;
  strokeWidth?: number;
}

export type IconComponent = (props: IconProps) => React.JSX.Element;

/** Нэрээр нь дүрс зурна: `<Icon name="flame" size={16} />`. */
export function Icon({ name, size = 20, strokeWidth = ICON_STROKE, ...rest }: IconProps & { name: IconName }) {
  return (
    <svg
      viewBox="0 0 24 24"
      width={size}
      height={size}
      fill="none"
      stroke="currentColor"
      strokeWidth={strokeWidth}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden
      {...rest}
      // Өгөгдөл нь эх кодын тогтмол (ICON_PATHS) — хэрэглэгчийн оролт хэзээ ч орохгүй.
      dangerouslySetInnerHTML={{ __html: ICON_PATHS[name] }}
    />
  );
}

const make = (name: IconName): IconComponent => {
  const C = (props: IconProps) => <Icon name={name} {...props} />;
  C.displayName = `Icon(${name})`;
  return C;
};

export const Film = make('film');
export const Music = make('music');
export const Bus = make('bus');
export const Plane = make('plane');
export const Train = make('train');
export const ShoppingBag = make('bag');
export const ShoppingCart = make('cart');
export const Hospital = make('hospital');
export const Flame = make('flame');
export const AlertTriangle = make('alert');
export const ParkingCircle = make('parking');
export const Wrench = make('wrench');
export const Utensils = make('utensils');
export const Layers = make('layers');
export const Crosshair = make('crosshair');
export const TrafficLight = make('trafficLight');
export const Plus = make('plus');
export const Navigation = make('navigation');
export const Check = make('check');
export const X = make('x');
export const ChevronUp = make('chevronUp');
export const ChevronRight = make('chevronRight');
export const MapPin = make('pin');
export const Users = make('users');
export const History = make('history');
export const Trash = make('trash');
export const Eye = make('eye');
export const EyeOff = make('eyeOff');
export const Taxi = make('taxi');
export const Car = make('car');
export const Clock = make('clock');
export const Snowflake = make('snowflake');
export const CloudSnow = make('cloudSnow');
export const Globe = make('globe');
export const Refresh = make('refresh');
export const Smartphone = make('smartphone');
export const Monitor = make('monitor');
export const Lightbulb = make('lightbulb');
export const Hand = make('hand');
export const Search = make('search');
export const Save = make('save');
export const Copy = make('copy');
export const ExternalLink = make('externalLink');
export const Move = make('move');
export const Undo = make('undo');
export const Download = make('download');
