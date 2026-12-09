js
import { ApolloServer } from '@apollo/server';
import { startStandaloneServer } from '@apollo/server/standalone';
import { ApolloGateway } from '@apollo/gateway';

const gateway = new ApolloGateway({
  serviceList: [
    { name: 'booking-subgraph', url: process.env.BOOKING_SUBGRAPH_URL || 'http://booking-subgraph:4001/' },
    { name: 'hotel-subgraph', url: process.env.HOTEL_SUBGRAPH_URL || 'http://hotel-subgraph:4002/' },
    { name: 'promocode-subgraph', url: process.env.PROMOCODE_SUBGRAPH_URL || 'http://promocode-subgraph:4003/' },
  ],
});

const server = new ApolloServer({ gateway, subscriptions: false });

startStandaloneServer(server, {
  listen: { port: 4000 },
  context: async ({ req }) => ({ req }),
}).then(({ url }) => {
  console.log(`🚀 Gateway ready at ${url}`);
});