const { ApolloServer, gql, ForbiddenError } = require('apollo-server');
const { buildSubgraphSchema } = require('@apollo/subgraph');

const PORT = process.env.PORT || 4001;

// Кандидаты URL монолита: сначала env, затем имена в docker-сети
// и опубликованный на хосте порт (8084) как гарантированный запасной вариант.
const MONOLITH_URLS = [
  process.env.MONOLITH_URL,
  'http://hotelio-monolith:8080',
  'http://monolith:8080',
  'http://host.docker.internal:8084',
].filter(Boolean);

const typeDefs = gql`
  schema
    @link(url: "https://specs.apollo.dev/federation/v2.3",
          import: ["@key"])
  {
    query: Query
  }

  type Hotel @key(fields: "id", resolvable: false) {
    id: ID!
  }

  type Booking @key(fields: "id") {
    id: ID!
    userId: ID!
    hotelId: ID!
    promoCode: String
    discountPercent: Float
    checkIn: String!
    checkOut: String!
    status: String!
    hotel: Hotel
  }

  type Query {
    bookingsByUser(userId: ID!): [Booking!]!
    userBookings(userId: ID!): [Booking!]!
    booking(id: ID!): Booking
  }
`;

// Заглушка: работает, если монолит недоступен (локальная отладка).
const STUB = [
  { id: 'b1', userId: 'user1', hotelId: 'h1', promoCode: 'SUMMER', discountPercent: 20, checkIn: '2026-12-10', checkOut: '2026-12-15', status: 'ACTIVE' },
  { id: 'b2', userId: 'user1', hotelId: 'h2', promoCode: null, discountPercent: null, checkIn: '2026-12-20', checkOut: '2026-12-22', status: 'ACTIVE' },
  { id: 'b3', userId: 'user2', hotelId: 'h1', promoCode: 'TESTCODE1', discountPercent: 10, checkIn: '2026-12-11', checkOut: '2026-12-14', status: 'ACTIVE' },
];

function normalize(raw) {
  if (!raw) return raw;
  return {
    id: String(raw.id ?? raw.booking_id ?? ''),
    userId: String(raw.userId ?? raw.user_id ?? ''),
    hotelId: String(raw.hotelId ?? raw.hotel_id ?? ''),
    promoCode: raw.promoCode ?? raw.promo_code ?? null,
    discountPercent: raw.discountPercent ?? raw.discount_percent ?? null,
    checkIn: raw.checkIn ?? raw.check_in ?? '',
    checkOut: raw.checkOut ?? raw.check_out ?? '',
    status: raw.status ?? 'ACTIVE',
  };
}

async function fetchWithTimeout(url, ms) {
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), ms);
  try {
    return await fetch(url, { signal: ctrl.signal });
  } finally {
    clearTimeout(t);
  }
}

async function fetchBookings(userId) {
  const errors = [];
  for (const base of MONOLITH_URLS) {
    try {
      const res = await fetchWithTimeout(`${base}/api/bookings?userId=${encodeURIComponent(userId)}`, 3000);
      if (!res.ok) {
        errors.push(`${base} -> HTTP ${res.status}`);
        continue;
      }
      const data = await res.json();
      const list = Array.isArray(data) ? data : (data.bookings ?? []);
      console.log(`[booking-subgraph] OK: ${base}, получено ${list.length} броней для ${userId}`);
      return list.map(normalize);
    } catch (e) {
      errors.push(`${base} -> ${e.message}`);
    }
  }
  throw new Error(`Монолит недоступен (${errors.join('; ')})`);
}

function requireAuth(ctx) {
  if (!ctx.userId) throw new ForbiddenError('ACL: отсутствует заголовок userid');
}

function requireAccess(ctx, userId) {
  requireAuth(ctx);
  if (ctx.userId !== userId) {
    throw new ForbiddenError(`ACL: пользователь ${ctx.userId} не может смотреть бронирования ${userId}`);
  }
}

const resolvers = {
  Query: {
    bookingsByUser: async (_, { userId }, ctx) => {
      requireAccess(ctx, userId);
      return fetchBookings(userId);
    },
    userBookings: async (_, { userId }, ctx) => {
      requireAccess(ctx, userId);
      return fetchBookings(userId);
    },
    booking: async (_, { id }, ctx) => {
      requireAuth(ctx);
      const all = await fetchBookings(ctx.userId);
      const found = all.find((b) => b.id === id);
      if (!found) {
        throw new ForbiddenError(`ACL: бронирование ${id} не принадлежит пользователю ${ctx.userId}`);
      }
      return found;
    },
  },
};

const server = new ApolloServer({
  schema: buildSubgraphSchema([{ typeDefs, resolvers }]),
  context: ({ req }) => ({ userId: req.headers['userid'] }),
});

server.listen({ port: PORT }).then(({ url }) => console.log(`booking-subgraph готов: ${url}`));
