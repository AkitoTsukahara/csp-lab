self.onmessage = ({ data }) => {
  const total = data.reduce((sum, amount) => sum + amount, 0);
  self.postMessage(data.map((amount) => (amount * 100) / total));
};
