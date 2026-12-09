import { ApolloServer } from '@apollo/server';
import { startStandaloneServer } from '@apollo/server/standalone';
import { buildSubgraphSchema } from '@apollo/subgraph';
import gql from 'graphql-tag';

const MONOLITH_URL = process.env.MONOLITH_URL || 'http://monolith:8080';

const typeDefs = gql`
  type Booking @key(fields: "id") {
    id: ID!
    userId: String!
    hotelId: String!
    promoCode: String
    discountPercent: Float!   # после @override резолвится в promocode-subgraph
  }

  type Query {
    bookingsByUser(userId: String!): [Booking!]!
  }
`;

const resolvers = {
  Query: {
    bookingsByUser: async (_, { userId }, { req }) => {
      const uid = req.headers['userid'];
      if (!uid || uid !== userId) return [];

      const res = await fetch(
        `${MONOLITH_URL}/api/bookings?userId=${encodeURIComponent(userId)}`
      );
      if (!res.ok) return [];
      const list = await res.json();
      return list.map((b) => ({ ...b, discountPercent: b.discountPercent ?? 0 }));
    },
  },
};

const server = new ApolloServer({
  schema: buildSubgraphSchema([{ typeDefs, resolvers }]),
});

startStandaloneServer(server, {
  listen: { port: 4001 },
  context: async ({ req }) => ({ req }),
}).then(() => {
  console.log('✅ Booking subgraph ready at http://localhost:4001/');
});
