import { Controller, Get, Header, Inject, Query } from '@nestjs/common'
import { ExchangeRatesService } from './exchange-rates.service'
import type { ExchangeRateHistoryResponse, ExchangeRatesResponse } from './exchange-rates.types'

@Controller('exchange-rates')
export class ExchangeRatesController {
  constructor(@Inject(ExchangeRatesService) private readonly exchangeRates: ExchangeRatesService) {}

  @Get()
  @Header('Cache-Control', 'public, max-age=3600, stale-if-error=86400')
  rates(): Promise<ExchangeRatesResponse> {
    return this.exchangeRates.getRates()
  }

  @Get('history')
  @Header('Cache-Control', 'public, max-age=3600, stale-if-error=86400')
  history(
    @Query('base') base: string | undefined,
    @Query('quote') quote: string | undefined,
    @Query('from') from: string | undefined,
    @Query('to') to: string | undefined,
  ): Promise<ExchangeRateHistoryResponse> {
    return this.exchangeRates.getHistory({ base, quote, from, to })
  }
}
