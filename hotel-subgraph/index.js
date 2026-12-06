const { ApolloServer, gql } = require('apollo-server');
const { buildSubgraphSchema } = require('@apollo/subgraph');
const DataLoader = require('dataloader');

const MONOLITH_URL = process.env.MONOLITH_URL || 'http://hotelio-monolith:8080';
const PORT = process.env.PORT || 4002;

const typeDefs = gql`
  schema
    @link(url: "https://specs.apollo.dev/federation/v2.3",
          import: ["@key"])
  {
    query: Query
  }

  type Hotel @key(fields: "id") {
    id: ID!
    name: String!
    city: String!
    address: String
    rating: Float
  }

  type Query {
    hotelsByIds(ids: [ID!]!): [Hotel]!
    hotel(id: ID!): Hotel
  }
`;

// Заглушка: работает, если внешний источник данных недоступен.
const STUB = {
  h1: { id: 'h1', name: 'Grand Seoul Palace', city: 'Seoul', address: 'Gangnam-gu, Seoul', rating: 4.6 },
  h2: { id: 'h2', name: 'Busan Sea View', city: 'Busan', address: 'Haeundae, Busan', rating: 4.2 },
  h3: { id: 'h3', name: 'Old Motel', city: 'Seoul', address: 'Nowon-gu, Seoul', rating: 2.9 },
};

function normalize(h) {
  return {
    id: String(h.id ?? h.hotel_id ?? ''),
    name: h.name ?? '',
    city: h.city ?? h.cityName ?? '',
    address: h.address ?? null,
    rating: h.rating ?? h.avgRating ?? null,
  };
}

// БАТЧИНГ: все id за один вызов, а не по одному на каждую бронь (защита от N+1).
async function fetchHotelsByIds(ids) {
  console.log(`[hotel-subgraph] БАТЧ: ${ids.length} id одним вызовом: [${ids.join(', ')}]`);
  try {
    const res = await fetch(`${MONOLITH_URL}/api/hotels`);
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const data = await res.json();
    const list = Array.isArray(data) ? data : (data.hotels ?? []);
    const byId = new Map(list.map((h) => [String(h.id ?? h.hotel_id ?? ''), normalize(h)]));
    return ids.map((id) => byId.get(String(id)) ?? null);
  } catch (e) {
    console.warn(`[hotel-subgraph] внешний источник недоступен (${e.message}), использую заглушку`);
    return ids.map((id) => STUB[String(id)] ?? null);
  }
}

const resolvers = {
  Query: {
    hotelsByIds: (_, { ids }, ctx) => ctx.hotelLoader.loadMany(ids).then((r) => r.filter(Boolean)),
    hotel: (_, { id }, ctx) => ctx.hotelLoader.load(id),
  },
  // Entity-резолвер federation: Booking.hotel попадает сюда.
  // DataLoader батчит и кеширует: N броней -> 1 запрос к данным отелей.
  Hotel: {
    __resolveReference: (hotel, ctx) => ctx.hotelLoader.load(hotel.id),
  },
};

const server = new ApolloServer({
  schema: buildSubgraphSchema([{ typeDefs, resolvers }]),
  context: () => ({
    // DataLoader создаётся на каждый запрос — кеш живёт в пределах запроса
    hotelLoader: new DataLoader((ids) => fetchHotelsByIds(ids)),
  }),
});

server.listen({ port: PORT }).then(({ url }) => console.log(`hotel-subgraph готов: ${url}`));
