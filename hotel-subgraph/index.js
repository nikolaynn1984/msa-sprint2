import { ApolloServer } from '@apollo/server';
import { startStandaloneServer } from '@apollo/server/standalone';
import { buildSubgraphSchema } from '@apollo/subgraph';
import gql from 'graphql-tag';
import DataLoader from 'dataloader';

const MONOLITH_URL = process.env.MONOLITH_URL || 'http://monolith:8080';

const typeDefs = gql`
  extend schema @link(
    url: "https://specs.apollo.dev/federation/v2.3",
    import: ["@key", "@external", "@requires"]
  )

  type Hotel @key(fields: "id") {
    id: ID!
    name: String        # в монолите поля name нет — резолвится в null
    city: String
    rating: Float
    description: String
  }

  # Связь booking -> hotel: без этого extension gateway не знает,
  # в какой субграф отправлять hotel { ... }
  extend type Booking @key(fields: "id") {
    id: ID! @external
    hotelId: String! @external
    hotel: Hotel @requires(fields: "hotelId")
  }

  type Query {
    hotelsByIds(ids: [ID!]!): [Hotel!]!
  }
`;

const batchHotels = async (ids) => {
  const hotels = await Promise.all(
    ids.map((id) =>
      fetch(`${MONOLITH_URL}/api/hotels/${encodeURIComponent(id)}`)
        .then((r) => (r.ok ? r.json() : null))
        .catch(() => null)
    )
  );
  const byId = new Map(hotels.filter(Boolean).map((h) => [String(h.id), h]));
  // порядок обязан совпадать с порядком запроса
  return ids.map((id) => byId.get(String(id)) ?? null);
};

const hotelLoader = new DataLoader(batchHotels, { cache: true });

const resolvers = {
  Hotel: {
    __resolveReference: (hotel) => hotelLoader.load(String(hotel.id)),
  },
  Booking: {
    hotel: (booking) => hotelLoader.load(String(booking.hotelId)),
  },
  Query: {
    hotelsByIds: (_, { ids }) => Promise.all(ids.map((id) => hotelLoader.load(String(id)))),
  },
};

const server = new ApolloServer({
  schema: buildSubgraphSchema([{ typeDefs, resolvers }]),
});

startStandaloneServer(server, {
  listen: { port: 4002 },
}).then(() => {
  console.log('✅ Hotel subgraph ready at http://localhost:4002/');
});
