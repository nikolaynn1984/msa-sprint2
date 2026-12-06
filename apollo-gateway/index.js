const { ApolloServer } = require('apollo-server');
const { ApolloGateway, IntrospectAndCompose, RemoteGraphQLDataSource } = require('@apollo/gateway');

// Заголовки клиента не передаются в субграфы автоматически.
// Прокидываем userid в каждый субграф через RemoteGraphQLDataSource.
class HeaderForwardingDataSource extends RemoteGraphQLDataSource {
  willSendRequest({ request, context }) {
    const headers = context && context.req && context.req.headers;
    if (headers && headers['userid']) {
      request.http.headers.set('userid', headers['userid']);
      console.log(`[gateway] forwarding userid=${headers['userid']}`);
    }
  }
}

const gateway = new ApolloGateway({
  supergraphSdl: new IntrospectAndCompose({
    subgraphs: [
      { name: 'booking-subgraph', url: process.env.BOOKING_SUBGRAPH_URL || 'http://booking-subgraph:4001/' },
      { name: 'hotel-subgraph', url: process.env.HOTEL_SUBGRAPH_URL || 'http://hotel-subgraph:4002/' },
      { name: 'promocode-subgraph', url: process.env.PROMOCODE_SUBGRAPH_URL || 'http://promocode-subgraph:4003/' },
    ],
  }),
  buildService({ url }) {
    return new HeaderForwardingDataSource({ url });
  },
});

const server = new ApolloServer({
  gateway,
  subscriptions: false,
  context: ({ req }) => ({ req }),
});

server.listen({ port: process.env.PORT || 4000 }).then(({ url }) => {
  console.log(`apollo-gateway готов: ${url} (GraphQL Playground)`);
});
