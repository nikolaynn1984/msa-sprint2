import { ApolloServer } from '@apollo/server';
import { startStandaloneServer } from '@apollo/server/standalone';
import { buildSubgraphSchema } from '@apollo/subgraph';
import gql from 'graphql-tag';
import DataLoader from 'dataloader';

const MONOLITH_URL = process.env.MONOLITH_URL || 'http://monolith:8080';

const typeDefs = gql`
  extend schema @link(
    url: "https://specs.apollo.dev/federation/v2.3",
    import: ["@key", "@external", "@override", "@requires"]
  )

  type DiscountInfo {
    isValid: Boolean!
    originalDiscount: Float!
    finalDiscount: Float!
    description: String
    expiresAt: String
    applicableHotels: [ID!]!
  }

  extend type Booking @key(fields: "id") {
    id: ID! @external
    promoCode: String @external
    userId: String! @external
    discountPercent: Float! @override(from: "booking-subgraph")
    discountInfo: DiscountInfo @requires(fields: "promoCode userId")
  }

  type Query {
    validatePromoCode(code: String!, hotelId: ID): DiscountInfo!
    activePromoCodes: [DiscountInfo!]!
  }
`;

const fetchPromo = async (code) => {
  const res = await fetch(`${MONOLITH_URL}/api/promos/${encodeURIComponent(code)}`);
  return res.ok ? res.json() : null;
};

const fetchBookingsByUser = async (userId) => {
  const res = await fetch(`${MONOLITH_URL}/api/bookings?userId=${encodeURIComponent(userId)}`);
  return res.ok ? res.json() : [];
};

const INVALID = (description) => ({
  isValid: false,
  originalDiscount: 0,
  finalDiscount: 0,
  description,
  expiresAt: null,
  applicableHotels: [],
});

// Повторяем логику PromoCodeService.validate монолита:
// промокод существует, не expired, и если vipOnly — пользователь VIP
async function resolveInfo(booking, { storedDiscountLoader }) {
  if (!booking.promoCode) return INVALID('Промокод не указан');

  const promo = await fetchPromo(booking.promoCode);
  if (!promo) return INVALID('Промокод не найден');

  let vip = false;
  if (booking.userId) {
    try {
      const r = await fetch(`${MONOLITH_URL}/api/users/${encodeURIComponent(booking.userId)}/vip`);
      vip = r.ok ? await r.json() : false;
    } catch { /* считаем не VIP */ }
  }
  const isValid = !promo.expired && (!promo.vipOnly || vip);

  return {
    isValid,
    originalDiscount: await storedDiscountLoader.load({
      userId: booking.userId,
      id: booking.id,
    }),
    finalDiscount: isValid ? promo.discount : 0,
    description: promo.description,
    expiresAt: promo.validUntil,
    applicableHotels: [],
  };
}

const resolvers = {
  Booking: {
    // @override: скидка теперь считается здесь по актуальному промокоду
    discountPercent: async (booking, _, ctx) => {
      const info = await resolveInfo(booking, ctx);
      return info.finalDiscount;
    },
    // ВАЖНО: promoCode и userId берём из representation (parent), не из args
    discountInfo: (booking, _, ctx) => resolveInfo(booking, ctx),
  },
  Query: {
    // без userId VIP-статус неизвестен — проверяем только expired
    validatePromoCode: async (_, { code }) => {
      const promo = await fetchPromo(code);
      if (!promo) return INVALID('Промокод не найден');
      const isValid = !promo.expired && !promo.vipOnly;
      return {
        isValid,
        originalDiscount: promo.discount,
        finalDiscount: isValid ? promo.discount : 0,
        description: promo.description,
        expiresAt: promo.validUntil,
        applicableHotels: [],
      };
    },
    activePromoCodes: async () => {
      const res = await fetch(`${MONOLITH_URL}/api/promos/all-active`);
      // если такого эндпоинта в монолите нет — вернём пустой список
      return res.ok ? res.json().then((list) =>
        list.filter((p) => !p.expired).map((p) => ({
          isValid: true,
          originalDiscount: p.discount,
          finalDiscount: p.discount,
          description: p.description,
          expiresAt: p.validUntil,
          applicableHotels: [],
        }))
      ) : [];
    },
  },
};

const server = new ApolloServer({
  schema: buildSubgraphSchema([{ typeDefs, resolvers }]),
});

startStandaloneServer(server, {
  listen: { port: 4003 },
  context: async () => {
    // исходное значение скидки берём из БД бронирований через REST монолита;
    // DataLoader группирует по userId, чтобы не плодить N+1
    const storedDiscountLoader = new DataLoader(async (keys) => {
      const cache = new Map();
      return Promise.all(
        keys.map(async ({ userId, id }) => {
          if (!cache.has(userId)) cache.set(userId, await fetchBookingsByUser(userId));
          const found = (cache.get(userId) ?? []).find((b) => String(b.id) === String(id));
          return found ? (found.discountPercent ?? 0) : 0;
        })
      );
    });
    return { storedDiscountLoader };
  },
}).then(() => {
  console.log('✅ Promocode subgraph ready at http://localhost:4003/');
});
