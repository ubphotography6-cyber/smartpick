import type { Banner, Product } from '../types/deal';

export const HERO_SHOWCASE_IMAGE = '/src/assets/images/hero_deals_showcase_1797068701780.jpg';
export const SECOND_BANNER_IMAGE = '/src/assets/images/hero_tech_banner_1797072679099.jpg';

export const SAMPLE_BANNERS: Omit<Banner, 'created_at'>[] = [
  {
    id: 'sample_banner_1',
    image: HERO_SHOWCASE_IMAGE,
    title: 'Handpicked Temu Steals Worth Clicking',
    subtitle: 'Verified markdowns across electronics, desk setups, and home essentials.',
    link_url: '',
    order: 0,
  },
  {
    id: 'sample_banner_2',
    image: SECOND_BANNER_IMAGE,
    title: 'Smart Home & Audio Drops',
    subtitle: 'Up to 65% off trending chargers, LED clocks, and everyday gadgets.',
    link_url: '',
    order: 1,
  },
];

export const SAMPLE_PRODUCTS: Omit<Product, 'created_at'>[] = [
  {
    id: 'sample_earbuds_anc',
    title: 'Aether ANC Wireless Earbuds with Matte Copper Charging Case',
    image: '/src/assets/images/product_wireless_earbuds_1797068702536.jpg',
    original_price: 39.99,
    offer_price: 14.49,
    discount_percent: 64,
    temu_link: 'https://www.temu.com/search_result.html?search_key=wireless+anc+earbuds',
    category: 'electronics',
    description: 'Active noise cancellation, 32-hour total battery life, and USB-C fast charging in a pocket-sized matte finish.',
    clicks: 42,
  },
  {
    id: 'sample_desk_lamp_led',
    title: 'Foldable Aluminum LED Desk Lamp with Digital Clock & Calendar',
    image: '/src/assets/images/product_desk_lamp_1797068701864.jpg',
    original_price: 45.0,
    offer_price: 18.9,
    discount_percent: 58,
    temu_link: 'https://www.temu.com/search_result.html?search_key=foldable+led+desk+lamp',
    category: 'home-kitchen',
    description: 'Stepless color temperature dimming, eye-care flicker-free LED bar, and built-in backlit time and date display.',
    clicks: 29,
  },
  {
    id: 'sample_milk_frother',
    title: 'USB-C Rechargeable Stainless Steel Electric Milk Frother',
    image: '/src/assets/images/product_milk_frother_1797068701511.jpg',
    original_price: 24.99,
    offer_price: 8.79,
    discount_percent: 65,
    temu_link: 'https://www.temu.com/search_result.html?search_key=electric+milk+frother',
    category: 'home-kitchen',
    description: '3-speed high-torque whisk creates microfoam for lattes, matcha, and iced coffee in under 15 seconds.',
    clicks: 64,
  },
];
