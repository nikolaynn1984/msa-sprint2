import { ApolloServer } from '@apollo/server';
import { startStandaloneServer } from '@apollo/server/standalone';
import { buildSubgraphSchema } from '@apollo/subgraph';
import gql from 'graphql-tag';

const MONOLITH_URL = process.env.MONOLITH_URL || 'http://monolith:8080';

const typeDefs = gql`
  extend schema @link(
    url: "https://specs.apollo.dev/federation/v2.3",
    import: ["@key"]
  )

  type Booking @key(fields: "id") {
    id: ID!
    userId: String!
    hotelId: String!
    promoCode: String
    discountPercent: Float! 
  }

  type Query {
    bookingsByUser(userId: String!): [Booking!]!
  }
`;

const resolvers = {
   Query: {
    bookingsByUser: async (_, { userId }) => {
      const res = await fetch(
        `${MONOLITH_URL}/api/bookings?userId=${encodeURIComponent(userId)}`
      );
      if (!res.ok) throw new Error(`Monolith responded ${res.status}`);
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
